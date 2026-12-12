import CoreGraphics
import Foundation
import ImageIO

let canvas = 1024
let body = CGRect(x: 100, y: 100, width: 824, height: 824)
let cornerRadius: CGFloat = 185

struct IconError: Error {
    let message: String
}

func makeIcon(from source: URL, to destination: URL) throws {
    guard
        let input = CGImageSourceCreateWithURL(source as CFURL, nil),
        let logo = CGImageSourceCreateImageAtIndex(input, 0, nil)
    else {
        throw IconError(message: "Cannot read \(source.path)")
    }
    guard
        let space = CGColorSpace(name: CGColorSpace.sRGB),
        let context = CGContext(
            data: nil,
            width: canvas,
            height: canvas,
            bitsPerComponent: 8,
            bytesPerRow: 0,
            space: space,
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        )
    else {
        throw IconError(message: "Cannot create a drawing context")
    }
    context.interpolationQuality = .high
    context.addPath(
        CGPath(roundedRect: body, cornerWidth: cornerRadius, cornerHeight: cornerRadius, transform: nil)
    )
    context.clip()
    context.draw(logo, in: body)
    guard
        let icon = context.makeImage(),
        let output = CGImageDestinationCreateWithURL(destination as CFURL, "public.png" as CFString, 1, nil)
    else {
        throw IconError(message: "Cannot create \(destination.path)")
    }
    CGImageDestinationAddImage(output, icon, nil)
    guard CGImageDestinationFinalize(output) else {
        throw IconError(message: "Cannot write \(destination.path)")
    }
}

let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
let icons = root.appendingPathComponent("resources/icons")
try FileManager.default.createDirectory(at: icons, withIntermediateDirectories: true)

for name in ["xl", "braces"] {
    try makeIcon(
        from: root.appendingPathComponent("build/logos/\(name).jpg"),
        to: icons.appendingPathComponent("\(name).png")
    )
}

let packaged = root.appendingPathComponent("build/icon.png")
try Data(contentsOf: icons.appendingPathComponent("xl.png")).write(to: packaged)
