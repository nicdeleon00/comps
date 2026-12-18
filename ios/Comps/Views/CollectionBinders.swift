import SwiftUI

/// What the New / Rename sheet is doing.
enum BinderSheetMode: Identifiable {
    case new
    case rename(Binder)
    var id: String { switch self { case .new: "new"; case let .rename(b): b.id.uuidString } }
}

/// All · Main · your binders · +. Names only: counts and values are in the header.
/// Long-press a binder for Rename and Delete (docs/design/binders.md).
struct BinderChips: View {
    let binders: [Binder]
    let selected: UUID?
    var pick: (UUID?) -> Void
    var add: () -> Void
    var rename: (Binder) -> Void
    var remove: (Binder) -> Void

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                chip("All", on: selected == nil) { pick(nil) }
                ForEach(binders) { b in
                    chip(b.name, on: selected == b.id) { pick(b.id) }
                        .contextMenu {
                            Button { rename(b) } label: { Label("Rename", systemImage: "pencil") }
                            if !b.isMain { Button(role: .destructive) { remove(b) } label: { Label("Delete binder", systemImage: "trash") } }
                        }
                }
                if binders.count - 1 < Binder.maxCount {
                    Button(action: add) {
                        Image(systemName: "plus")
                            .font(.subheadline.weight(.semibold))
                            .frame(minWidth: 34, minHeight: 34)
                            .background(Color(.tertiarySystemFill), in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("New binder")
                }
            }
            .padding(.horizontal, 1)
        }
        .padding(.bottom, 8)
    }

    private func chip(_ title: String, on: Bool, action: @escaping () -> Void) -> some View {
        Button { withAnimation(.snappy) { action() } } label: {
            Text(title)
                .font(.subheadline.weight(.semibold))
                .lineLimit(1)
                .padding(.horizontal, 13).padding(.vertical, 7)
                .foregroundStyle(on ? Color.white : .primary)
                .background(on ? Color.accentColor : Color(.tertiarySystemFill), in: Capsule())
                .frame(minHeight: 34)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// One field: Name. Used for a new binder and for renaming.
struct BinderSheet: View {
    let mode: BinderSheetMode
    /// The binder just created (nil for a rename).
    var done: (Binder?) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var shownError: String?

    private var existing: Binder? { if case let .rename(b) = mode { b } else { nil } }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Trade binder", text: $name)
                        .submitLabel(.done)
                        .onSubmit(save)
                        .onChange(of: name) { _, v in if v.count > 40 { name = String(v.prefix(40)) } }
                } footer: {
                    if let shownError { Text(shownError).foregroundStyle(Color.down) }
                }
            }
            .navigationTitle(existing == nil ? "New binder" : "Rename binder")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Save", action: save) }
            }
            .onAppear { name = existing?.name ?? "" }
        }
        .presentationDetents([.medium])
    }

    private func save() {
        let watch = Watchlist.shared
        if let err = Binder.nameError(name, in: watch.allBinders, except: existing?.id) { shownError = err; return }
        if let existing {
            watch.renameBinder(existing.id, to: name)
            done(nil)
        } else {
            guard let b = watch.createBinder(name) else { shownError = "You can have up to \(Binder.maxCount) binders."; return }
            done(b)
        }
        dismiss()
    }
}
