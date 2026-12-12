import { useRef, useState } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Keyboard,
  Mic,
  PanelsTopLeft,
  Puzzle,
  Sparkles,
  X,
  AudioLines,
  MousePointer2,
  Check,
  WandSparkles,
} from "lucide-react";
import { Dialog, Keys, Orb, type Navigate, type Page } from "./AppShell";

const guides = [
  {
    title: "Meet Voicela",
    detail: "A quick tour of your voice assistant.",
    page: "Dashboard",
    steps: [
      "Choose Dictation to write or Agent to run a command.",
      "Open the voice panel to keep Voicela above your other windows.",
      "On Windows, hold Ctrl + Space to speak in your selected mode. Release to finish.",
    ],
  },
  {
    title: "Dictation mode",
    detail: "Turn natural speech into polished text.",
    page: "Dictation",
    steps: [
      "Choose Dictation and hold Ctrl + Space, or type a draft.",
      "Try saying “new paragraph” to add a break. Choose a writing style and check the preview.",
      "Copy your text, or capture a Windows text field with Ctrl + Shift + E and review before inserting.",
    ],
  },
  {
    title: "Agent mode",
    detail: "Ask Voicela to take action.",
    page: "Agent",
    steps: [
      "Enable the tools you want in Apps.",
      "Try typing “Open Notepad” in Agent. Review the plan, then select Run plan. Spoken commands run on release.",
      "For requests that need approval, check the details in the panel and approve or cancel.",
    ],
  },
  {
    title: "Voice panel",
    detail: "Stay in the app you’re using.",
    page: "Settings",
    steps: [
      "Select Voice panel in the sidebar.",
      "Use the mode selector to choose Agent or Dictation. The microphone stays off until you start it.",
      "Expand the panel to review a request. Open the workspace to see your draft or tasks.",
    ],
  },
] satisfies { title: string; detail: string; page: Page; steps: string[] }[];
function Mini({ index }: { index: number }) {
  return (
    <div className={"mini scene" + index} aria-hidden="true">
      {index === 0 ? (
        <div className="mini-window">
          <div>
            <strong>voicela</strong>
            <i />
            <i />
            <i />
            <i />
          </div>
          <div>
            <b>
              <Orb />
              Welcome to Voicela
            </b>
            <span>
              <Mic /> Dictation <Sparkles /> Agent
            </span>
            <i />
            <i />
          </div>
          <MousePointer2 />
        </div>
      ) : index === 1 ? (
        <div className="mini-type">
          <span>Hey, are we still on for lunch?</span>
          <span>Yes, see you at noon!</span>
          <b>
            <AudioLines /> Listening
          </b>
        </div>
      ) : (
        <div className="mini-agent">
          <div>
            <Orb />
            {index === 2 ? "Create a note" : "Listening…"}
            <AudioLines />
          </div>
          {index === 2 && (
            <span>
              <Check /> Shopping list
            </span>
          )}
        </div>
      )}
    </div>
  );
}
export function Dashboard({
  name,
  go,
  openPanel,
  setup,
  configured,
  shortcut,
}: {
  name: string;
  go: Navigate;
  openPanel: () => void;
  setup: () => void;
  configured: boolean;
  shortcut: string;
}) {
  const [guide, setGuide] = useState<number | null>(null);
  const [slide, setSlide] = useState(0);
  const rail = useRef<HTMLDivElement>(null);
  const hour = new Date().getHours();
  const greet = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
  const [edge, setEdge] = useState([true, false]);
  const scroll = (dir: number) => {
    const el = rail.current!;
    el.scrollBy({
      left: dir * (el.children[0].clientWidth + 16),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  };
  const item = guide === null ? null : guides[guide];
  return (
    <div className="dashboard">
      <div className="row greet">
        <h1>
          <Orb />
          {name ? "Good " + greet + ", " + name.split(" ")[0] : "Welcome to Voicela"}
        </h1>
        <button className="button" onClick={openPanel}>
          <PanelsTopLeft />
          Open panel
        </button>
      </div>
      <div className="modes">
        {(
          [
            ["Dictation", Mic, "dictate"],
            ["Agent", Sparkles, "ask"],
          ] as const
        ).map(([mode, Icon, verb]) => (
          <button className="tile" key={mode} onClick={() => go(mode)}>
            <strong>
              <Icon />
              {mode} mode
              <ChevronRight />
            </strong>
            <span>
              {shortcut.includes("in use") ? (
                "Open voice controls"
              ) : (
                <>
                  Hold <Keys keys="Ctrl+Space" /> to {verb}
                </>
              )}
            </span>
          </button>
        ))}
      </div>
      <div className="section-head">
        <h2>{configured ? "Quick actions" : "Get started"}</h2>
      </div>
      <div className="group shortcuts">
        <button onClick={configured ? () => go("Settings", "Voice") : setup}>
          <b>{configured ? <Keyboard /> : <WandSparkles />}</b>
          <span>
            <strong>{configured ? "Voice preferences" : "Set up your voice"}</strong>
            <small>
              {configured
                ? "Adjust your microphone, language and shortcuts."
                : "Choose your language and try your first dictation."}
            </small>
          </span>
          <em className="button">{configured ? "Customize" : "Start setup"}</em>
          <ChevronRight />
        </button>
        <button onClick={() => go("Apps")}>
          <b>
            <Puzzle />
          </b>
          <span>
            <strong>Connect your apps</strong>
            <small>Choose what Voicela can access and do for you.</small>
          </span>
          <em className="button">Explore apps</em>
          <ChevronRight />
        </button>
      </div>
      <div className="section-head row">
        <h2>Tutorials</h2>
        <div className="arrows">
          {[ChevronLeft, ChevronRight].map((Icon, i) => (
            <button
              key={i}
              aria-label={i ? "Next tutorials" : "Previous tutorials"}
              disabled={edge[i]}
              onClick={() => scroll(i ? 1 : -1)}
            >
              <Icon />
            </button>
          ))}
        </div>
      </div>
      <div
        className="rail"
        ref={rail}
        onScroll={(e) => {
          const el = e.currentTarget;
          setEdge([el.scrollLeft < 2, el.scrollWidth - el.scrollLeft - el.clientWidth < 2]);
        }}
      >
        {guides.map((g, i) => (
          <button
            key={g.title}
            className="tutorial"
            onClick={() => {
              setGuide(i);
              setSlide(0);
            }}
          >
            <Mini index={i} />
            <div className="tutorial-info">
              <div className="row">
                {!i && <b>START HERE</b>}
                <small>3 steps</small>
              </div>
              <strong>{g.title}</strong>
              <p>{g.detail}</p>
            </div>
          </button>
        ))}
      </div>
      {item && guide !== null && (
        <Dialog title={item.title} close={() => setGuide(null)}>
          <article className="lesson">
            <Mini index={guide} />
            <button className="close" aria-label="Close tutorial" onClick={() => setGuide(null)}>
              <X />
            </button>
            <div key={slide}>
              <small>Step {slide + 1} of 3</small>
              <h2>{item.title}</h2>
              <p>{item.steps[slide]}</p>
              <div className="row">
                <button disabled={slide === 0} className="button" onClick={() => setSlide(slide - 1)}>
                  Back
                </button>
                <button
                  className="primary"
                  onClick={() => {
                    if (slide < 2) setSlide(slide + 1);
                    else {
                      setGuide(null);
                      if (guide === 0) setup();
                      else if (guide === 3) openPanel();
                      else go(item.page);
                    }
                  }}
                >
                  {slide < 2 ? "Continue" : guide === 0 ? "Start setup" : guide === 3 ? "Open panel" : "Try it"}
                  <ArrowRight />
                </button>
              </div>
            </div>
          </article>
        </Dialog>
      )}
    </div>
  );
}
