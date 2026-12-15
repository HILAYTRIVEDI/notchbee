// swift-tools-version: 6.2
import PackageDescription

let package = Package(
    name: "NotchpilotCore",
    platforms: [.macOS(.v26), .iOS(.v26)],
    products: [
        .library(name: "NotchpilotCore", targets: ["NotchpilotCore"]),
        .library(name: "NotchbeeBridge", targets: ["NotchbeeBridge"]),
        .executable(name: "notchbee", targets: ["notchbee"])
    ],
    targets: [
        /// The agent bridge's wire format and socket client. No dependencies, so the command-line tool stays small.
        .target(name: "NotchbeeBridge"),
        .target(name: "NotchpilotCore", dependencies: ["NotchbeeBridge"]),
        /// `notchbee`: the command outside agents run from their hooks.
        .executableTarget(name: "notchbee", dependencies: ["NotchbeeBridge"]),
        .testTarget(name: "NotchpilotCoreTests", dependencies: ["NotchpilotCore", "NotchbeeBridge"])
    ]
)
