import PhotosUI
import SwiftUI
import UIKit
import UniformTypeIdentifiers

/// A lesson plan sent as a picture: a photo of the printed page, or a
/// screenshot. The server reads it with Claude, the same as a PDF's text.
///
/// Every picture goes up as a JPEG no longer than `maxSide` on its longest
/// edge. An iPhone stores photos as HEIC, which the server cannot read, and a
/// full-size photo can pass the server's 5MB limit for a picture. Re-encoding
/// also drops the photo's location.
enum PlanPicture {
    static let maxSide: CGFloat = 2400
    static let quality: CGFloat = 0.85

    static let unreadable = "Could not open that picture. Try a screenshot of the plan, or paste it instead."

    struct Failure: LocalizedError {
        let errorDescription: String?
    }

    /// A plan picker's document types, plus pictures.
    static func importTypes(_ documents: [UTType]) -> [UTType] {
        documents + [.image]
    }

    static func isPicture(_ url: URL) -> Bool {
        UTType(filenameExtension: url.pathExtension)?.conforms(to: .image) ?? false
    }

    /// The bytes and name to upload for a picked file. A picture becomes a
    /// JPEG; anything else goes as it is. Call it while any security scope on
    /// the URL is open.
    static func uploadable(_ url: URL) throws -> (data: Data, filename: String) {
        guard isPicture(url) else { return (try Data(contentsOf: url), url.lastPathComponent) }
        guard let image = UIImage(contentsOfFile: url.path), let jpeg = jpeg(image) else {
            throw Failure(errorDescription: unreadable)
        }
        return (jpeg, url.deletingPathExtension().lastPathComponent + ".jpg")
    }

    /// The picture as JPEG, turned the right way up and no longer than
    /// `maxSide`.
    static func jpeg(_ image: UIImage) -> Data? {
        let longest = max(image.size.width, image.size.height)
        guard longest > 0 else { return nil }
        let scale = min(1, maxSide / longest)
        let size = CGSize(width: (image.size.width * scale).rounded(), height: (image.size.height * scale).rounded())
        let format = UIGraphicsImageRendererFormat.default()
        // The image is already at its own scale; the screen's would multiply
        // the pixels back up on a Retina device.
        format.scale = 1
        format.opaque = true
        let drawn = UIGraphicsImageRenderer(size: size, format: format).image { ctx in
            UIColor.white.setFill()
            ctx.fill(CGRect(origin: .zero, size: size))
            image.draw(in: CGRect(origin: .zero, size: size))
        }
        return drawn.jpegData(compressionQuality: quality)
    }

    /// A picture from Photos or the camera, written where the existing file
    /// upload can read it.
    static func file(from image: UIImage) throws -> URL {
        guard let data = jpeg(image) else { throw Failure(errorDescription: unreadable) }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("lesson-plan-photo.jpg")
        try data.write(to: url, options: .atomic)
        return url
    }
}

/// The three ways to pick a plan, as menu items: a file, a photo already
/// taken, or a new one. The camera is left out where there is none (the
/// simulator), where it would open nothing.
struct PlanSourceMenuItems: View {
    let onFiles: () -> Void
    let onPhotos: () -> Void
    let onCamera: () -> Void

    var body: some View {
        Button(action: onFiles) { Label("Choose a file", systemImage: "folder") }
        Button(action: onPhotos) { Label("Choose from Photos", systemImage: "photo.on.rectangle") }
        if UIImagePickerController.isSourceTypeAvailable(.camera) {
            Button(action: onCamera) { Label("Take a photo", systemImage: "camera") }
        }
    }
}

/// The Photos picker and the camera for a plan picker. A chosen picture comes
/// back as a JPEG file, ready for the same upload a picked file goes through.
struct PlanPictureSources: ViewModifier {
    @Binding var showPhotos: Bool
    @Binding var showCamera: Bool
    let onPicked: (Result<URL, Error>) -> Void

    @State private var item: PhotosPickerItem?

    func body(content: Content) -> some View {
        content
            .photosPicker(isPresented: $showPhotos, selection: $item, matching: .images)
            .onChange(of: item) { _, picked in
                guard let picked else { return }
                Task {
                    defer { item = nil }
                    do {
                        guard let data = try await picked.loadTransferable(type: Data.self), let image = UIImage(data: data) else {
                            throw PlanPicture.Failure(errorDescription: PlanPicture.unreadable)
                        }
                        onPicked(.success(try PlanPicture.file(from: image)))
                    } catch {
                        onPicked(.failure(error))
                    }
                }
            }
            .sheet(isPresented: $showCamera) {
                CameraCapture { image in
                    // Nil is the teacher backing out: nothing to say.
                    guard let image else { return }
                    onPicked(Result { try PlanPicture.file(from: image) })
                }
                .ignoresSafeArea()
            }
    }
}

extension View {
    func planPictureSources(showPhotos: Binding<Bool>, showCamera: Binding<Bool>, onPicked: @escaping (Result<URL, Error>) -> Void) -> some View {
        modifier(PlanPictureSources(showPhotos: showPhotos, showCamera: showCamera, onPicked: onPicked))
    }
}
