import Foundation
import ScreenCaptureKit
import AppKit
import ApplicationServices
import Vision
import ImageIO

struct Failure: LocalizedError {
    let message: String
    init(_ s: String) { message = s }
    var errorDescription: String? { message }
}
struct Label: Codable {
    let text: String
    let x, y: Int
}
struct Frame: Encodable {
    let labels: [Label]
    let width, height: Int
    let jpeg: String?
    let thumb: [UInt8]
}
func recognize(_ image: CGImage, width: Int, height: Int, includeImage: Bool) throws -> Frame {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = false
    request.recognitionLanguages = ["en-US", "zh-Hans"]
    try VNImageRequestHandler(cgImage: image).perform([request])
    let labels = (request.results ?? []).compactMap { item -> Label? in
        guard let line = item.topCandidates(1).first, line.confidence >= 0.45 else { return nil }
        return Label(text: line.string, x: Int(item.boundingBox.midX * CGFloat(width)),
                     y: Int((1 - item.boundingBox.midY) * CGFloat(height)))
    }
    var jpeg: String?
    if includeImage {
        let ratio = min(1, 1024.0 / Double(max(image.width, image.height)))
        let w = Int(Double(image.width) * ratio), h = Int(Double(image.height) * ratio)
        guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0,
                                  space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
            else { throw Failure("Image scaling failed") }
        ctx.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
        guard let scaled = ctx.makeImage(),
              let bytes = NSBitmapImageRep(cgImage: scaled).representation(using: .jpeg, properties: [.compressionFactor:0.72])
            else { throw Failure("Image encoding failed") }
        jpeg = bytes.base64EncodedString()
    }
    var thumb = [UInt8](repeating: 0, count: 16*9)
    try thumb.withUnsafeMutableBytes { data in
        guard let ctx = CGContext(data:data.baseAddress,width:16,height:9,bitsPerComponent:8,bytesPerRow:16,
                                  space:CGColorSpaceCreateDeviceGray(),bitmapInfo:CGImageAlphaInfo.none.rawValue)
                else {throw Failure("Thumbnail failed")}
        ctx.interpolationQuality = .high
        ctx.draw(image, in:CGRect(x:0,y:0,width:16,height:9))
    }
    return Frame(labels: labels, width: width, height: height, jpeg: jpeg, thumb: thumb.map { $0/32 })
}
@available(macOS 14.0, *)
func capture(_ includeImage: Bool) async throws -> Frame {
    guard CGPreflightScreenCaptureAccess() else { throw Failure("Screen Recording is off. Grant access to your terminal in System Settings, then restart it.") }
    let content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly:true)
    guard let display = content.displays.first(where: { $0.displayID == CGMainDisplayID() })
        else { throw Failure("Main display unavailable") }
    let config = SCStreamConfiguration()
    config.width = display.width
    config.height = display.height
    config.showsCursor = false
    let filter = SCContentFilter(display: display, excludingWindows: [])
    let image = try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: config)
    return try recognize(image, width: display.width, height: display.height, includeImage: includeImage)
}
func stringValue(_ element: AXUIElement, _ name: String) -> String? {
    var v: CFTypeRef?
    guard AXUIElementCopyAttributeValue(element, name as CFString, &v) == .success else {return nil}
    return v as? String
}
// No synthesized coordinates. Only press an accessible button whose identity
// still matches the inspected process, visible title and point.
func checkButton(_ label: Label, expectedPID: Int32?) throws -> Int32 {
    guard AXIsProcessTrusted() else {throw Failure("Accessibility access is required for press mode")}
    let system = AXUIElementCreateSystemWide()
    var button: AXUIElement?
    guard AXUIElementCopyElementAtPosition(system, Float(label.x), Float(label.y), &button) == .success,
          let b = button, stringValue(b,kAXRoleAttribute) == kAXButtonRole,
          stringValue(b,kAXTitleAttribute) == label.text else {throw Failure("No matching accessible button here")}
    var pid: pid_t = 0
    guard AXUIElementGetPid(b,&pid) == .success, pid > 0,
          let app = NSRunningApplication(processIdentifier: pid),
          app.bundleIdentifier != "com.apple.systempreferences",
          app.bundleIdentifier != "com.apple.SecurityAgent",
          app.bundleIdentifier != "com.apple.loginwindow"
          else { throw Failure("Cannot establish an eligible target") }
    if let expectedPID {
        guard expectedPID == pid, AXUIElementPerformAction(b,kAXPressAction as CFString) == .success
          else {throw Failure("Target changed or refused the press")}
    }
    return pid
}
@main struct Screen {
    static func main() async {
        do {
            let args = Array(CommandLine.arguments.dropFirst())
            let result: Data
            if args.first == "file", args.count>=2 {
                guard let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: args[1]) as CFURL,nil),
                      let image = CGImageSourceCreateImageAtIndex(src,0,nil) else {throw Failure("Cannot load fixture")}
                result = try JSONEncoder().encode(recognize(image,width:image.width,height:image.height,includeImage: args.contains("--jpeg")))
            } else if args.first=="snapshot" {
                guard #available(macOS 14.0, *) else {throw Failure("macOS 14+ required")}
                result = try JSONEncoder().encode(await capture(args.contains("--jpeg")))
            } else if (args.first=="inspect" && args.count==4) || (args.first=="press" && args.count==5) {
                guard let x = Int(args[2]), let y = Int(args[3]) else {throw Failure("Bad position")}
                let pid = args.count==5 ? Int32(args[4]) : nil
                guard args.count==4 || pid != nil else {throw Failure("Bad process")}
                let owner = try checkButton(Label(text:args[1], x:x, y:y), expectedPID:pid)
                result = try JSONEncoder().encode(["pid":owner])
            } else {throw Failure("Expected snapshot, file, inspect or press")}
            FileHandle.standardOutput.write(result)
        } catch {
            FileHandle.standardError.write(Data((error.localizedDescription+"\n").utf8))
            exit(1)
        }
    }
}
