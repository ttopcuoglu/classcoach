import SwiftUI

/// The teacher's "From my supervisor": observations and lesson plan reviews a
/// supervisor sent them. Mirrors the web's Grow item of the same name, which
/// shows only once something has been sent.
struct FromMySupervisorView: View {
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                PanelHeader(
                    eyebrow: "Wivoza · Grow",
                    title: "From my supervisor",
                    subtitle: "Observations, walkthrough notes and lesson plan reviews your supervisor sent you."
                ) { EmptyView() }
                ReceivedObservationsList()
                ReceivedWalkthroughsList()
                ReceivedPlanReviewsList()
            }
            .padding()
        }
        .background(AppTheme.background)
        .navigationTitle("From my supervisor")
        .navigationBarTitleDisplayMode(.inline)
    }
}
