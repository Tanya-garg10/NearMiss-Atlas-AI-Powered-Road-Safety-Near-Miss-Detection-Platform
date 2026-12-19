import { ArrowRight, Camera, FileSpreadsheet, Layers, MapPin, ShieldAlert, Video } from 'lucide-react';
import { HERO_INTERSECTION_IMAGE, SAMPLE_SCENES } from '../data/sampleScenes';

interface LandingPageProps {
  onStartAnalysing: () => void;
  onOpenDashboard: () => void;
}

export function LandingPage({ onStartAnalysing, onOpenDashboard }: LandingPageProps) {
  return (
    <div className="min-h-screen bg-[#F8F8F5] text-[#17212B]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-[#E2E4DF] bg-[#F8F8F5]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-8 px-6 lg:px-10">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-[#17212B] whitespace-nowrap shrink-0"
          >
            NearMiss Atlas
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#4A5968]">
            <a href="#problem" className="hover:text-[#17212B] transition-colors whitespace-nowrap shrink-0">
              Problem
            </a>
            <a href="#how-it-works" className="hover:text-[#17212B] transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#capabilities" className="hover:text-[#17212B] transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <a href="#methodology" className="hover:text-[#17212B] transition-colors whitespace-nowrap shrink-0">
              Methodology
            </a>
          </nav>

          <button
            onClick={onStartAnalysing}
            className="rounded-lg bg-[#1D4E89] px-4 py-2 text-sm font-medium text-white hover:bg-[#163D6B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Start Analysing
          </button>
        </div>
      </header>

      <main id="top">
        {/* Hero Split */}
        <section className="mx-auto max-w-[1280px] px-6 py-14 lg:px-10 lg:py-20">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-stretch">
            <div className="flex flex-col justify-center lg:col-span-5">
              <p className="text-sm font-medium text-[#0F766E]">
                Road safety intelligence · Pedestrian & two-wheeler focus
              </p>
              <h1
                className="mt-4 font-display font-semibold tracking-tight text-[#17212B]"
                style={{ fontSize: 'clamp(2.35rem, 4vw, 3.65rem)', lineHeight: 1.08, textWrap: 'balance' }}
              >
                Detect the danger before the crash.
              </h1>
              <p className="mt-5 max-w-[54ch] text-base leading-relaxed text-[#4A5968]">
                NearMiss Atlas analyses recorded road footage and live camera feeds to surface potential conflict events between pedestrians and two-wheelers—complete with tracking IDs, polygon zones, evidence frames, and honest uncertainty notes.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  onClick={onStartAnalysing}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#1D4E89] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#163D6B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Start Analysing
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  onClick={onOpenDashboard}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#D4D8D1] bg-white px-5 py-2.5 text-sm font-medium text-[#17212B] hover:bg-[#F1F2EE] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open Dashboard
                </button>
              </div>
              <p className="mt-6 text-xs text-[#6C7A89]">
                Runs real object detection in-browser (COCO-SSD + ByteTrack-style tracker) with local SQLite storage · Includes Python FastAPI + YOLOv8 reference backend
              </p>
            </div>

            <div className="lg:col-span-7">
              <div className="relative h-full min-h-[320px] overflow-hidden rounded-xl border border-[#E2E4DF] bg-[#E8EBE5]">
                <img
                  src={HERO_INTERSECTION_IMAGE}
                  alt="Elevated camera view of a busy Indian urban intersection with pedestrians crossing near motorcycles and buses"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#17212B]/85 via-[#17212B]/40 to-transparent px-5 py-4">
                  <p className="text-xs font-medium text-white/90">
                    Elevated crossing geometry · Uncalibrated monocular camera view · Indian urban traffic mix
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 4-column plain summary strip below hero split */}
          <div className="mt-12 grid grid-cols-1 gap-6 border-t border-[#E2E4DF] pt-8 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="font-mono text-sm font-semibold text-[#1D4E89]">6 Classes</p>
              <p className="mt-1 text-sm text-[#4A5968]">Person, motorcycle, bicycle, car, bus, and truck detection.</p>
            </div>
            <div>
              <p className="font-mono text-sm font-semibold text-[#0F766E]">Two-Stage Tracking</p>
              <p className="mt-1 text-sm text-[#4A5968]">Persistent IDs with velocity prediction across crowded frames.</p>
            </div>
            <div>
              <p className="font-mono text-sm font-semibold text-[#C2410C]">Explainable Risk</p>
              <p className="mt-1 text-sm text-[#4A5968]">Low, Medium, and High categories with plain-language reasons.</p>
            </div>
            <div>
              <p className="font-mono text-sm font-semibold text-[#17212B]">Zero Fake Data</p>
              <p className="mt-1 text-sm text-[#4A5968]">Every chart, event snapshot, and report comes from real runs.</p>
            </div>
          </div>
        </section>

        {/* Problem & Solution */}
        <section id="problem" className="border-t border-[#E2E4DF] bg-white">
          <div className="mx-auto max-w-[1280px] px-6 py-16 lg:px-10 lg:py-20">
            <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <h2 className="font-display text-3xl font-semibold tracking-tight text-[#17212B]" style={{ textWrap: 'balance' }}>
                  Why monitor potential conflicts before crashes occur
                </h2>
                <p className="mt-4 text-base leading-relaxed text-[#4A5968]">
                  On crowded urban corridors, pedestrians and two-wheelers routinely share narrow, unmarked lanes. Waiting for collision statistics leaves safety teams blind to recurring close calls caused by sudden crossings, blind spots, and roadside obstructions.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-x-8 gap-y-8 sm:grid-cols-2 lg:col-span-7">
                <div className="border-t border-[#E2E4DF] pt-4">
                  <h3 className="font-display text-base font-semibold text-[#17212B]">01. Sudden pedestrian crossings</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#4A5968]">
                    Pedestrians frequently step off curbs between parked vehicles or buses into approaching two-wheeler paths.
                  </p>
                </div>
                <div className="border-t border-[#E2E4DF] pt-4">
                  <h3 className="font-display text-base font-semibold text-[#17212B]">02. Unsafe lateral proximity</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#4A5968]">
                    Motorcycles and scooters filter closely beside pedestrians where reaction margins shrink within a fraction of a second.
                  </p>
                </div>
                <div className="border-t border-[#E2E4DF] pt-4">
                  <h3 className="font-display text-base font-semibold text-[#17212B]">03. Partial occlusion</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#4A5968]">
                    Stopped buses, trees, and storefronts briefly mask road users; two-stage tracking preserves ID continuity during short drops.
                  </p>
                </div>
                <div className="border-t border-[#E2E4DF] pt-4">
                  <h3 className="font-display text-base font-semibold text-[#17212B]">04. Systematic evidence review</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#4A5968]">
                    Convert raw CCTV and dashcam clips into timestamped risk indicators, frame snapshots, and zone-level heatmaps.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="mx-auto max-w-[1280px] px-6 py-16 lg:px-10 lg:py-20">
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl font-semibold tracking-tight text-[#17212B]">
              From raw video to reviewable safety insights
            </h2>
            <p className="mt-3 text-base text-[#4A5968]">
              Each analysis stage runs transparently and records actual outputs inside the local SQLite database.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3 lg:grid-cols-5">
            {[
              { step: '01', title: 'Input Footage', desc: 'Upload MP4/WebM video, connect a live webcam, or test built-in road scenes.' },
              { step: '02', title: 'Object Detection', desc: 'Detect pedestrians, motorcycles, bicycles, cars, buses, and trucks per sampled frame.' },
              { step: '03', title: 'Multi-Object Tracking', desc: 'Maintain IDs, trajectories, and foot-point positions across frames.' },
              { step: '04', title: 'Conflict Analysis', desc: 'Measure image-coordinate proximity, convergence, zone entries, and gated TTC/PET.' },
              { step: '05', title: 'Reports & Heatmaps', desc: 'Persist events with JPEG snapshots, inspect heatmaps, and export CSV or PDF.' },
            ].map((item) => (
              <div key={item.step} className="rounded-xl border border-[#E2E4DF] bg-white p-5">
                <p className="font-mono text-xs font-medium text-[#1D4E89]">{item.step}</p>
                <h3 className="mt-2 font-display text-base font-semibold text-[#17212B]">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#4A5968]">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Capabilities Bento + Sample Scenes */}
        <section id="capabilities" className="border-t border-[#E2E4DF] bg-white">
          <div className="mx-auto max-w-[1280px] px-6 py-16 lg:px-10 lg:py-20">
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <div className="max-w-2xl">
                <h2 className="font-display text-3xl font-semibold tracking-tight text-[#17212B]">
                  Core platform capabilities
                </h2>
                <p className="mt-3 text-base text-[#4A5968]">
                  Built as a modular, inspectable workflow for transport researchers, civic engineers, and safety audits.
                </p>
              </div>
              <button
                onClick={onStartAnalysing}
                className="self-start text-sm font-medium text-[#1D4E89] hover:underline whitespace-nowrap cursor-pointer"
              >
                Try on sample scenes →
              </button>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  icon: Video,
                  title: 'Annotated Video Analysis',
                  desc: 'Process MP4 or WebM footage frame by frame, inspect live progress, and download the annotated WebM output.',
                },
                {
                  icon: Camera,
                  title: 'Live Camera Mode',
                  desc: 'Run real-time detection and conflict indicators via browser webcam with graceful handling if permissions are declined.',
                },
                {
                  icon: ShieldAlert,
                  title: 'Explainable Conflict Engine',
                  desc: 'Every alert states the tracked IDs, image-coordinate separation, zone context, and why it received its risk category.',
                },
                {
                  icon: Layers,
                  title: 'Polygon Conflict Zones',
                  desc: 'Draw custom polygonal crosswalk or intersection zones directly on the reference frame and filter events by zone.',
                },
                {
                  icon: MapPin,
                  title: 'Video-Coordinate Heatmaps',
                  desc: 'Visualize detection density and potential conflict clusters in frame space—clearly separated from geographic maps.',
                },
                {
                  icon: FileSpreadsheet,
                  title: 'CSV & PDF Export',
                  desc: 'Export complete timestamped event tables, uncertainty caveats, and executive summaries for offline review.',
                },
              ].map((cap) => {
                const Icon = cap.icon;
                return (
                  <div key={cap.title} className="rounded-xl border border-[#E2E4DF] bg-[#F8F8F5] p-6">
                    <Icon className="h-5 w-5 text-[#1D4E89]" aria-hidden="true" />
                    <h3 className="mt-4 font-display text-base font-semibold text-[#17212B]">{cap.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#4A5968]">{cap.desc}</p>
                  </div>
                );
              })}
            </div>

            {/* Built-in Test Scenarios Preview */}
            <div className="mt-14 border-t border-[#E2E4DF] pt-10">
              <h3 className="font-display text-xl font-semibold text-[#17212B]">
                Built-in road test scenes for immediate verification
              </h3>
              <p className="mt-2 text-sm text-[#4A5968]">
                No MP4 on hand? Open Video Analysis to run real neural object detection directly on these Indian road scenes.
              </p>
              <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
                {SAMPLE_SCENES.map((scene) => (
                  <div key={scene.id} className="overflow-hidden rounded-xl border border-[#E2E4DF] bg-white">
                    <div className="aspect-[16/9] w-full overflow-hidden bg-[#E8EBE5]">
                      <img
                        src={scene.imageUrl}
                        alt={scene.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="p-4">
                      <p className="text-xs text-[#6C7A89]">{scene.scenario}</p>
                      <h4 className="mt-1 font-display text-sm font-semibold text-[#17212B]">{scene.title}</h4>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#4A5968]">{scene.description}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Honest Methodology Note */}
        <section id="methodology" className="mx-auto max-w-[1280px] px-6 py-16 lg:px-10 lg:py-20">
          <div className="rounded-xl border border-[#E2E4DF] bg-white p-8 lg:p-10">
            <h2 className="font-display text-2xl font-semibold tracking-tight text-[#17212B]">
              Measurement transparency & safety caveats
            </h2>
            <div className="mt-5 grid grid-cols-1 gap-8 md:grid-cols-2">
              <div className="space-y-3 text-sm leading-relaxed text-[#4A5968]">
                <p>
                  <strong className="font-semibold text-[#17212B]">Uncalibrated monocular footage:</strong> Single-camera CCTV and dashcam videos cannot yield accurate real-world metres or km/h without homography calibration. NearMiss Atlas reports normalized frame-diagonal separation and pixel distances explicitly.
                </p>
                <p>
                  <strong className="font-semibold text-[#17212B]">Potential conflict indicators, not confirmed crashes:</strong> Close image-plane overlap can occur due to camera perspective or occlusion. Human verification of snapshots and timestamps is essential.
                </p>
              </div>
              <div className="space-y-3 text-sm leading-relaxed text-[#4A5968]">
                <p>
                  <strong className="font-semibold text-[#17212B]">Gated TTC & PET metrics:</strong> Time-to-Collision (TTC) appears only when tracked relative velocities indicate active convergence; Post-Encroachment Time (PET) appears only when two road users exit and enter the same configured polygon zone sequentially.
                </p>
                <p>
                  <strong className="font-semibold text-[#17212B]">Honest inference stack:</strong> The live web workspace runs pretrained TensorFlow.js COCO-SSD directly in your browser with SQLite persistence. A modular Python FastAPI + YOLOv8 + ByteTrack backend is included in <code className="font-mono text-xs text-[#17212B]">backend/</code> for local GPU/CPU deployment.
                </p>
              </div>
            </div>
            <div className="mt-8">
              <button
                onClick={onStartAnalysing}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1D4E89] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#163D6B] transition-colors cursor-pointer"
              >
                Start Analysing
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E2E4DF] bg-white">
        <div className="mx-auto flex max-w-[1280px] flex-col items-start justify-between gap-4 px-6 py-8 text-xs text-[#6C7A89] sm:flex-row sm:items-center lg:px-10">
          <span className="font-display text-sm font-semibold text-[#17212B]">NearMiss Atlas</span>
          <span>Detect the danger before the crash · Road safety intelligence workspace</span>
          <button
            onClick={onOpenDashboard}
            className="font-medium text-[#1D4E89] hover:underline cursor-pointer"
          >
            Go to Dashboard
          </button>
        </div>
      </footer>
    </div>
  );
}
