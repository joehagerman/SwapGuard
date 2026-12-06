import AppKit
import CoreGraphics
import Foundation

let sizes = [16, 32, 48, 64, 96, 128, 256, 512, 1024]
let outDir = "/Users/joehagerman/safari_extension/extension/icons"
try? FileManager.default.createDirectory(atPath: outDir, withIntermediateDirectories: true)

for size in sizes {
    let s = CGFloat(size)
    let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil,
        pixelsWide: size,
        pixelsHigh: size,
        bitsPerSample: 8,
        samplesPerPixel: 4,
        hasAlpha: true,
        isPlanar: false,
        colorSpaceName: .deviceRGB,
        bytesPerRow: 0,
        bitsPerPixel: 0
    )!

    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    let ctx = NSGraphicsContext.current!.cgContext

    // Rounded rect background gradient
    let rect = CGRect(x: s * 0.06, y: s * 0.06, width: s * 0.88, height: s * 0.88)
    let radius = s * 0.22
    let path = CGPath(roundedRect: rect, cornerWidth: radius, cornerHeight: radius, transform: nil)
    ctx.addPath(path)
    ctx.clip()

    let colors = [
        CGColor(red: 0.05, green: 0.11, blue: 0.24, alpha: 1.0),
        CGColor(red: 0.01, green: 0.35, blue: 0.58, alpha: 1.0)
    ] as CFArray
    let space = CGColorSpaceCreateDeviceRGB()
    let grad = CGGradient(colorsSpace: space, colors: colors, locations: [0.0, 1.0])!
    ctx.drawLinearGradient(grad, start: CGPoint(x: 0, y: s), end: CGPoint(x: s, y: 0), options: [])

    // Draw shield outline & lightning/snowflake motif
    ctx.setStrokeColor(CGColor(red: 0.22, green: 0.74, blue: 0.97, alpha: 0.95))
    ctx.setLineWidth(max(1.5, s * 0.055))

    let shield = CGMutablePath()
    shield.move(to: CGPoint(x: s * 0.50, y: s * 0.78))
    shield.addLine(to: CGPoint(x: s * 0.74, y: s * 0.68))
    shield.addLine(to: CGPoint(x: s * 0.74, y: s * 0.45))
    shield.addQuadCurve(to: CGPoint(x: s * 0.50, y: s * 0.21), control: CGPoint(x: s * 0.74, y: s * 0.28))
    shield.addQuadCurve(to: CGPoint(x: s * 0.26, y: s * 0.45), control: CGPoint(x: s * 0.26, y: s * 0.28))
    shield.addLine(to: CGPoint(x: s * 0.26, y: s * 0.68))
    shield.closeSubpath()

    ctx.addPath(shield)
    ctx.setFillColor(CGColor(red: 0.06, green: 0.58, blue: 0.85, alpha: 0.35))
    ctx.drawPath(using: .fillStroke)

    // Inner checkmark / pulse bar
    ctx.setStrokeColor(CGColor(red: 0.20, green: 0.83, blue: 0.60, alpha: 1.0))
    ctx.setLineCap(.round)
    ctx.setLineJoin(.round)
    ctx.setLineWidth(max(1.5, s * 0.065))
    ctx.move(to: CGPoint(x: s * 0.39, y: s * 0.48))
    ctx.addLine(to: CGPoint(x: s * 0.47, y: s * 0.39))
    ctx.addLine(to: CGPoint(x: s * 0.62, y: s * 0.57))
    ctx.strokePath()

    NSGraphicsContext.restoreGraphicsState()

    if let pngData = rep.representation(using: .png, properties: [:]) {
        let fileURL = URL(fileURLWithPath: "\(outDir)/icon-\(size).png")
        try? pngData.write(to: fileURL)
    }
}
print("Generated all SwapGuard icons successfully.")
