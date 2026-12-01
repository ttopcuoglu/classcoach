import SwiftUI

// The teacher's copy of a lesson plan review a supervisor sent, read-only
// (web pages/planReviews/ReceivedPlanReview.tsx). Listed with observations
// under "From my supervisor".

/// Teacher: plan reviews a supervisor sent, as a section for From my
/// supervisor. Loads `/api/plan-reviews/received` itself; draws nothing when
/// there are none (or the list can't be read).
struct ReceivedPlanReviewsList: View {
    @State private var rows: [PlanReviewSummary] = []

    var body: some View {
        Group {
            if !rows.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Lesson plan reviews").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                    VStack(spacing: 0) {
                        ForEach(rows) { r in
                            NavigationLink {
                                ReceivedPlanReviewView(id: r.id)
                            } label: {
                                row(r)
                            }
                            .buttonStyle(.plain)
                            if r.id != rows.last?.id { Divider().overlay(AppTheme.hairline) }
                        }
                    }
                    .background(AppTheme.card, in: RoundedRectangle(cornerRadius: 18))
                    .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.hairline))
                }
            }
        }
        .task {
            if let loaded = try? await PlanReviewService.received() { rows = loaded }
        }
    }

    private func row(_ r: PlanReviewSummary) -> some View {
        HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 3) {
                Text(r.lessonTitle?.isEmpty == false ? r.lessonTitle! : "Lesson plan review")
                    .font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.textPrimary)
                    .multilineTextAlignment(.leading)
                let meta = [
                    r.reviewerName.map { "Reviewed by \($0)" },
                    SupervisionFormat.gradeLabel(r.gradeLevel),
                    SupervisionFormat.short(r.sentAt ?? r.createdAt, withYear: true),
                ].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
                if !meta.isEmpty {
                    Text(meta).font(.caption).foregroundStyle(AppTheme.textSecondary)
                }
            }
            Spacer(minLength: 6)
            Image(systemName: "chevron.right").font(.caption.weight(.semibold)).foregroundStyle(AppTheme.textSecondary)
        }
        .padding(.horizontal, 16).padding(.vertical, 14)
        .contentShape(Rectangle())
    }
}

/// One review the teacher received, read-only.
struct ReceivedPlanReviewView: View {
    let id: String
    @State private var review: PlanReview?
    @State private var error: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if let error {
                    Text(error).font(.subheadline).foregroundStyle(AppTheme.terracotta600)
                } else if review == nil {
                    ProgressView("Loading...").frame(maxWidth: .infinity).padding(.top, 20)
                }
                if let review, let report = review.report {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(review.lessonTitle?.isEmpty == false ? review.lessonTitle! : "Lesson plan review")
                            .font(.heading(.title2)).foregroundStyle(AppTheme.forest)
                        Text("Reviewed by \(review.reviewerName ?? "your supervisor"). Each Domain 1 level was set by your reviewer and cites your plan\u{2019}s own words.")
                            .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                    }
                    PlanReviewReportView(review: review, report: report)
                }
            }
            .padding(16)
        }
        .clearsFloatingTabBar()
        .background(AppTheme.background)
        .navigationTitle("Lesson plan review")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            do {
                review = try await PlanReviewService.receivedOne(id)
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}
