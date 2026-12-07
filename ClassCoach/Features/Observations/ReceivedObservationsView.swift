import SwiftUI

/// Teacher: observations a supervisor sent, as a section for "From my
/// supervisor". Loads its own list and renders nothing while empty.
/// Mirrors the observation rows of web/src/pages/observations/ReceivedObservations.tsx.
struct ReceivedObservationsList: View {
    @State private var rows: [Observation] = []

    var body: some View {
        Group {
            if !rows.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Observations").font(.heading(.title3)).foregroundStyle(AppTheme.forest)
                    VStack(spacing: 0) {
                        ForEach(Array(rows.enumerated()), id: \.element.id) { i, o in
                            NavigationLink {
                                ReceivedObservationDetailView(id: o.id)
                            } label: {
                                row(o)
                            }
                            .buttonStyle(.plain)
                            if i < rows.count - 1 { Divider().overlay(AppTheme.hairline) }
                        }
                    }
                    .background(AppTheme.card, in: RoundedRectangle(cornerRadius: 18))
                    .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.hairline))
                }
            }
        }
        .task {
            if let list = try? await ObservationService.received() { rows = list }
        }
    }

    private func row(_ o: Observation) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                Text(o.lessonTitle?.isEmpty == false ? o.lessonTitle! : "Observed lesson")
                    .font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.textPrimary)
                Text(["Observation", "from \(o.observerName ?? "your supervisor")",
                      ObservationFormat.shortDate(ObservationFormat.date(o.sentAt) ?? o.observedDate)]
                    .compactMap { $0 }.joined(separator: " · "))
                    .font(.caption).foregroundStyle(AppTheme.textSecondary)
            }
            Spacer(minLength: 0)
            Text("Open").font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.forest)
        }
        .padding(.horizontal, 16).padding(.vertical, 14)
        .contentShape(Rectangle())
    }
}

/// One observation sent to the teacher, read-only.
struct ReceivedObservationDetailView: View {
    let id: String
    @State private var o: Observation?
    @State private var error: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                if let error {
                    Text(error).font(.subheadline).foregroundStyle(AppTheme.terracotta600)
                } else if o == nil {
                    ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
                }
                if let o, let report = o.report {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(o.lessonTitle?.isEmpty == false ? o.lessonTitle! : "Observed lesson")
                            .font(.heading(.title2)).foregroundStyle(AppTheme.forest)
                        Text("Observed by \(o.observerName ?? "your supervisor"). \(ObservationFormat.heading(o, includeTeacher: false, includeLesson: false)).")
                            .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    Text("Each level was set by your observer. The evidence shows where it came from: what they observed, the notes they took, and what Wivoza heard in the recording.")
                        .font(.caption).foregroundStyle(AppTheme.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(12)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline, style: StrokeStyle(lineWidth: 1, dash: [4, 3])))
                    ObservationWithLessonTabs(lessonKey: o.hasLesson ? o.id : nil) {
                        ObservationReportContent(observation: o, report: report)
                    } load: { try await ObservationService.receivedLesson($0) }
                }
            }
            .padding(16)
        }
        .background(AppTheme.background.ignoresSafeArea())
        .navigationTitle("Observation")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            do { o = try await ObservationService.receivedOne(id) } catch { self.error = error.localizedDescription }
        }
    }
}
