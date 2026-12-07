import SwiftUI

/// The supervisor workspace on the iPhone. Mirrors the web's School
/// Workspace for a supervisor with WORKSPACE_VIEWS_ON off: Observe
/// (Observations, Lesson Plan Eval) and Review (Self Evaluations). Overview,
/// My Teachers and Reports stay off, as on the web (2026-11-24).
///
/// A supervisor who doesn't teach (`isSupervisorOnly`) gets these as their
/// tabs and none of the teacher tools, the web's rule. One who also teaches
/// keeps the teacher tabs and reaches this from Grow.
struct SupervisorTabsView: View {
    var body: some View {
        TabView {
            NavigationStack { ObservationsListView() }
                .tabItem { Label("Observe", systemImage: "eye.fill") }

            NavigationStack { WalkthroughsListView() }
                .tabItem { Label("Walkthroughs", systemImage: "envelope.fill") }

            NavigationStack { PlanReviewsListView() }
                .tabItem { Label("Plan Eval", systemImage: "doc.text.magnifyingglass") }

            NavigationStack { SharedSelfEvalsView() }
                .tabItem { Label("Self Evals", systemImage: "checklist") }

            NavigationStack { ProfileView() }
                .tabItem { Label("You", systemImage: "person.crop.circle") }
        }
        .tint(AppTheme.primary)
    }
}

/// The same three pages as a list, for a supervisor who also teaches.
struct SupervisorHubView: View {
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                PanelHeader(
                    eyebrow: "Wivoza · School Workspace",
                    title: "Supervision",
                    subtitle: "Observe a lesson, send a walkthrough note, evaluate a lesson plan, or review the Self Evaluations your teachers shared."
                ) { EmptyView() }
                .padding(.bottom, 4)

                NavigationLink { ObservationsListView() } label: {
                    HubRow(index: 0, label: "Observations", subtitle: "record and write up a classroom visit", systemImage: "eye.fill")
                }
                .buttonStyle(.plain)

                NavigationLink { WalkthroughsListView() } label: {
                    HubRow(index: 1, label: "Walkthrough Notes", subtitle: "a short note to the teacher after a visit", systemImage: "envelope.fill")
                }
                .buttonStyle(.plain)

                NavigationLink { PlanReviewsListView() } label: {
                    HubRow(index: 2, label: "Lesson Plan Eval", subtitle: "Domain 1 feedback on a plan", systemImage: "doc.text.magnifyingglass")
                }
                .buttonStyle(.plain)

                NavigationLink { SharedSelfEvalsView() } label: {
                    HubRow(index: 3, label: "Self Evaluations", subtitle: "shared by your teachers", systemImage: "checklist")
                }
                .buttonStyle(.plain)
            }
            .padding()
        }
        .background(AppTheme.background)
        .navigationTitle("Supervision")
        .navigationBarTitleDisplayMode(.inline)
    }
}
