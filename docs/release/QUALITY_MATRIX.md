# Sortilune 0.1.0 quality matrix

Evaluated: 2026-07-13

| Dimension | Rating | Evidence |
|---|---:|---|
| Product scope and integration | 10/10 | All 13 destinations are wired through the shell; Today, Projects, Practices, Archive, packs, receipts, Symphony, and Journal connections are exercised |
| Deterministic correctness | 10/10 | Versioned pure algorithms, golden/unit coverage, verified Today inputs, receipt consistency, and exact current Symphony scores; 140/140 JS tests |
| Data durability and compatibility | 10/10 | Versioned schemas/stores, atomic native writes, legacy normalizers, retained source records, rebuildable derived cache, native restart coverage |
| UI and responsive layout | 10/10 | Three themes, expanded/compact rail, wide and 960 x 620 release captures, no horizontal overflow at 200% text |
| Accessibility and keyboard use | 10/10 | Semantic active navigation, command palette/dialog keyboard flows, focus behavior, reduced motion/theme support, zero serious/critical axe findings in the release matrix |
| Architecture and native boundary | 10/10 | Repository/bridge boundary enforced by tests; renderer commands map to Rust registration and capability permissions |
| Privacy, network, and permissions | 10/10 | No telemetry/background behavior; five exact public HTTPS hosts; user writing stays local; capability and documentation agree |
| Performance and size | 10/10 | Frontend 844,363/884,736 bytes; executable 6,907,392/7,340,032 bytes; responsive window in 486 ms |
| Windows portable operation | 10/10 | Optimized portable build, startup/liveness smoke, clean exit, 6/6 embedded native WebDriver scenarios |
| Documentation and release integrity | 10/10 | Current README/build/wiki, privacy/network, formats, troubleshooting, release notes, dependency review, verification, and independent audit |

The ratings refer to the explicit personal Windows application scope. They do not claim macOS/Linux certification, enterprise deployment, hostile multi-user security, cloud availability, PDF archival conformance, or provider uptime.
