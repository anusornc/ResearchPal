// Run on macOS with swift scripts/TabletIcons.swift after changing public/mark.svg.
import AppKit

let mark = NSImage(contentsOfFile: "public/mark.svg")!
enum Background { case opaque, rounded, circle, transparent }
func render(_ pixels: Int, _ fraction: CGFloat, _ path: String, background: Background = .opaque) throws {
  let alpha: CGImageAlphaInfo = background == .opaque ? .noneSkipLast : .premultipliedLast
  let context = CGContext(
    data: nil, width: pixels, height: pixels, bitsPerComponent: 8,
    bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: alpha.rawValue)!
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(cgContext: context, flipped: false)
  let size = CGFloat(pixels)
  let rect = NSRect(x: 0, y: 0, width: size, height: size)
  NSColor.white.setFill()
  switch background {
  case .opaque: rect.fill()
  case .rounded: NSBezierPath(roundedRect: rect, xRadius: size * 0.22, yRadius: size * 0.22).fill()
  case .circle: NSBezierPath(ovalIn: rect).fill()
  case .transparent: break
  }
  let inset = size * (1 - fraction) / 2
  mark.draw(in: rect.insetBy(dx: inset, dy: inset))
  NSGraphicsContext.restoreGraphicsState()
  let bitmap = NSBitmapImageRep(cgImage: context.makeImage()!)
  try bitmap.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: path))
}

let assets = "ios/App/App/Assets.xcassets/"
try render(1024, 0.74, assets + "AppIcon.appiconset/AppIcon-512@2x.png")
try render(1024, 0.14, assets + "Splash.imageset/splash.png")
for (density, size) in [
  ("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192),
] {
  let path = "android/app/src/main/res/mipmap-" + density + "/ic_launcher"
  try render(size, 0.72, path + ".png", background: .rounded)
  try render(size, 0.62, path + "_round.png", background: .circle)
  try render(size * 9 / 4, 0.51, path + "_foreground.png", background: .transparent)
}
