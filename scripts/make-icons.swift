import CoreGraphics
import Foundation
import ImageIO

let canvas = 1024
let body = CGRect(x: 100, y: 100, width: 824, height: 824)
let cornerRadius: CGFloat = 185
let markCanvas = 256
let backgroundLevel = 14.0

struct IconError: Error {
    let message: String
}

func loadImage(from source: URL) throws -> CGImage {
    guard
        let input = CGImageSourceCreateWithURL(source as CFURL, nil),
        let image = CGImageSourceCreateImageAtIndex(input, 0, nil)
    else {
        throw IconError(message: "Cannot read \(source.path)")
    }
    return image
}

func makeContext(width: Int, height: Int) throws -> CGContext {
    guard
        let space = CGColorSpace(name: CGColorSpace.sRGB),
        let context = CGContext(
            data: nil,
            width: width,
            height: height,
            bitsPerComponent: 8,
            bytesPerRow: 0,
            space: space,
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        )
    else {
        throw IconError(message: "Cannot create a drawing context")
    }
    context.interpolationQuality = .high
    return context
}

func writePNG(_ context: CGContext, to destination: URL) throws {
    guard
        let image = context.makeImage(),
        let output = CGImageDestinationCreateWithURL(destination as CFURL, "public.png" as CFString, 1, nil)
    else {
        throw IconError(message: "Cannot create \(destination.path)")
    }
    CGImageDestinationAddImage(output, image, nil)
    guard CGImageDestinationFinalize(output) else {
        throw IconError(message: "Cannot write \(destination.path)")
    }
}

func makeIcon(from source: URL, to destination: URL) throws {
    let logo = try loadImage(from: source)
    let context = try makeContext(width: canvas, height: canvas)
    context.addPath(
        CGPath(roundedRect: body, cornerWidth: cornerRadius, cornerHeight: cornerRadius, transform: nil)
    )
    context.clip()
    context.draw(logo, in: body)
    try writePNG(context, to: destination)
}

func makeMark(from source: URL, to destination: URL) throws {
    let logo = try loadImage(from: source)
    let mask = try makeContext(width: logo.width, height: logo.height)
    mask.draw(logo, in: CGRect(x: 0, y: 0, width: logo.width, height: logo.height))
    guard let data = mask.data else {
        throw IconError(message: "Cannot read the pixels of \(source.path)")
    }
    let pixels = data.bindMemory(to: UInt8.self, capacity: mask.bytesPerRow * logo.height)

    var minX = logo.width
    var minY = logo.height
    var maxX = -1
    var maxY = -1
    for y in 0..<logo.height {
        for x in 0..<logo.width {
            let offset = y * mask.bytesPerRow + x * 4
            let luminance =
                0.2126 * Double(pixels[offset])
                + 0.7152 * Double(pixels[offset + 1])
                + 0.0722 * Double(pixels[offset + 2])
            var alpha = (luminance - backgroundLevel) / (255 - backgroundLevel)
            if alpha < 0.05 {
                alpha = 0
            } else if alpha > 0.95 {
                alpha = 1
            }
            pixels[offset] = 0
            pixels[offset + 1] = 0
            pixels[offset + 2] = 0
            pixels[offset + 3] = UInt8((alpha * 255).rounded())
            if alpha > 0.5 {
                minX = min(minX, x)
                minY = min(minY, y)
                maxX = max(maxX, x)
                maxY = max(maxY, y)
            }
        }
    }

    guard maxX >= 0 else {
        throw IconError(message: "No mark found in \(source.path)")
    }
    let bounds = CGRect(x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1)
        .insetBy(dx: -2, dy: -2)
    guard let cropped = mask.makeImage()?.cropping(to: bounds) else {
        throw IconError(message: "Cannot crop \(source.path)")
    }

    let context = try makeContext(width: markCanvas, height: markCanvas)
    let scale = CGFloat(markCanvas) / max(bounds.width, bounds.height)
    let size = CGSize(width: bounds.width * scale, height: bounds.height * scale)
    let origin = CGPoint(
        x: (CGFloat(markCanvas) - size.width) / 2,
        y: (CGFloat(markCanvas) - size.height) / 2
    )
    context.draw(cropped, in: CGRect(origin: origin, size: size))
    try writePNG(context, to: destination)
}

let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
let icons = root.appendingPathComponent("resources/icons")
try FileManager.default.createDirectory(at: icons, withIntermediateDirectories: true)

for name in ["xl", "braces"] {
    let logo = root.appendingPathComponent("build/logos/\(name).jpg")
    try makeIcon(from: logo, to: icons.appendingPathComponent("\(name).png"))
    try makeMark(from: logo, to: icons.appendingPathComponent("\(name)-mark.png"))
}

let packaged = root.appendingPathComponent("build/icon.png")
try Data(contentsOf: icons.appendingPathComponent("xl.png")).write(to: packaged)
