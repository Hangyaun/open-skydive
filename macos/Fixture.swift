import AppKit
let bitmap = NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:720,pixelsHigh:320,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
NSColor.white.setFill()
NSRect(x:0,y:0,width:720,height:320).fill()
let text = NSAttributedString(string:"Keep draft",attributes:[.font:NSFont.systemFont(ofSize:52),.foregroundColor:NSColor.black])
text.draw(at:NSPoint(x:360-text.size().width/2,y:160-text.size().height/2))
NSGraphicsContext.current = nil
try bitmap.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:".build/fixture.png"))
