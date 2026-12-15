import PhotosUI
import SwiftUI
import UIKit

/// Consent → ID type and number → photo → send. The photo is compressed to
/// under 150 KB on the phone before it leaves (performance-budget, contract).
struct VerificationView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var model = VerificationModel()
    @State private var pickerItem: PhotosPickerItem?
    @State private var showingCamera = false
    @State private var sent = 0
    @State private var done = false

    var body: some View {
        NavigationStack {
            Group {
                if done { sentView } else { form }
            }
            .werkBackground()
            .navigationTitle("Verify Your ID")
            .navigationBarTitleDisplayMode(.inline)
            .sensoryFeedback(.success, trigger: sent)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(done ? "Done" : "Cancel") { dismiss() }
                }
            }
        }
    }

    private var form: some View {
        Form {
            Section {
                Text("WERK checks your ID once, so posters and workers can trust each other.")
                Label("Only WERK staff who review IDs see the photo. Posters and workers never see it, only a Verified badge.",
                      systemImage: "eye.slash")
                Label("Your ID number is stored as a code that can't be turned back into the number.",
                      systemImage: "lock")
                Label("You can delete your account and this data at any time.", systemImage: "trash")
                Toggle("I agree to WERK using my ID to verify who I am", isOn: $model.consented)
            } header: {
                Text("Before you start")
            }

            if model.consented {
                Section("Your ID") {
                    Picker("ID type", selection: $model.idType) {
                        ForEach(IDType.allCases) { Text($0.label).tag($0) }
                    }
                    TextField("ID number", text: $model.idNumber)
                        .textInputAutocapitalization(.characters)
                        .autocorrectionDisabled()
                        .privacySensitive()
                }

                Section {
                    if let data = model.photo, let image = UIImage(data: data) {
                        Image(uiImage: image)
                            .resizable()
                            .scaledToFit()
                            .frame(maxHeight: 200)
                            .clipShape(RoundedRectangle(cornerRadius: 8))
                            .accessibilityLabel("Photo of your ID")
                        if let size = model.photoSizeText {
                            Text("Ready to send · \(size)").font(.footnote).foregroundStyle(.secondary)
                        }
                    }
                    let pickerTitle = model.photo == nil ? "Choose a Photo" : "Choose Another Photo"
                    PhotosPicker(selection: $pickerItem, matching: .images) {
                        Label(pickerTitle, systemImage: "photo")
                    }
                    if UIImagePickerController.isSourceTypeAvailable(.camera) {
                        Button {
                            showingCamera = true
                        } label: {
                            Label("Take a Photo", systemImage: "camera")
                        }
                    }
                } header: {
                    Text("Photo of the ID")
                } footer: {
                    Text("The whole card, flat, in good light, with the text readable.")
                }

                Section {
                    Button {
                        Task {
                            if await model.submit(using: { try await app.submitVerification($0) }) {
                                sent += 1
                                done = true
                            }
                        }
                    } label: {
                        HStack {
                            Text("Send for Review")
                            if model.isSending { Spacer(); ProgressView() }
                        }
                    }
                    .disabled(model.problem != nil || model.isSending)
                } footer: {
                    if let error = model.error {
                        Label(error, systemImage: "exclamationmark.triangle.fill").foregroundStyle(Color.werkDanger)
                    } else if let problem = model.problem {
                        Text(problem)
                    }
                }
            }
        }
        .onChange(of: pickerItem) { _, item in
            guard let item else { return }
            Task {
                if let data = try? await item.loadTransferable(type: Data.self) {
                    model.setPhoto(data: data)
                }
            }
        }
        .fullScreenCover(isPresented: $showingCamera) {
            CameraPicker { image in model.setPhoto(image) }
                .ignoresSafeArea()
        }
    }

    private var sentView: some View {
        ContentUnavailableView {
            Label("ID sent", systemImage: "clock.badge.checkmark")
        } description: {
            Text("We'll check it and update your profile. Until then your profile says \"ID under review\".")
        }
    }
}

/// The system camera, for a phone that has one (the simulator doesn't).
struct CameraPicker: UIViewControllerRepresentable {
    let onImage: (UIImage) -> Void
    @Environment(\.dismiss) private var dismiss

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let picker = UIImagePickerController()
        picker.sourceType = .camera
        picker.delegate = context.coordinator
        return picker
    }

    func updateUIViewController(_ controller: UIImagePickerController, context: Context) {}

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let parent: CameraPicker
        init(_ parent: CameraPicker) { self.parent = parent }

        func imagePickerController(_ picker: UIImagePickerController,
                                   didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            if let image = info[.originalImage] as? UIImage { parent.onImage(image) }
            parent.dismiss()
        }

        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
            parent.dismiss()
        }
    }
}
