import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AudioLines,
  Blocks,
  ChartNoAxesColumn,
  ChevronDown,
  CircleHelp,
  History,
  House,
  Mic,
  PanelsTopLeft,
  Settings2,
  Sparkles,
  Square,
  UserRound,
} from "lucide-react";
import "./shell.css";

const pages = {
  Dashboard: House,
  Insights: ChartNoAxesColumn,
  History,
  Dictation: Mic,
  Agent: Sparkles,
  Apps: Blocks,
  Settings: Settings2,
};
export type Page = keyof typeof pages;
export type Navigate = (page: Page, tab?: string) => void;
export function Orb() {
  return <span className="orb" aria-hidden="true" />;
}
export function Logo() {
  return (
    <span className="logo">
      <svg viewBox="0 0 40 36" width="34" aria-hidden="true">
        <path
          d="M1 10a4.1 4.1 0 0 1 7.5-3.4l11 21.3a4.1 4.1 0 0 1-7.4 3.6ZM14.2 8.5a4 4 0 1 1 7.2-3.6l3.4 6.9a4 4 0 1 1-7.2 3.6ZM30 5a4.2 4.2 0 1 1 7.6 3.6l-8.4 17a4.2 4.2 0 1 1-7.5-3.7Z"
          fill="currentColor"
        />
      </svg>
      voicela
    </span>
  );
}
export function Keys({ keys }: { keys: string }) {
  return (
    <span className="keys">
      {keys.split("+").map((key) => (
        <kbd key={key}>{key}</kbd>
      ))}
    </span>
  );
}
export function Tabs({
  tabs,
  active,
  change,
}: {
  tabs: string[];
  active: string;
  change: (value: string) => void;
}) {
  return (
    <div className="tabs">
      {tabs.map((tab) => (
        <button key={tab} aria-pressed={active === tab} onClick={() => change(tab)}>
          {tab}
        </button>
      ))}
    </div>
  );
}
export function Dialog({
  children,
  close,
  title,
  setup = false,
}: {
  children: ReactNode;
  close: () => void;
  title: string;
  setup?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      aria-label={title}
      className={setup ? "welcome" : ""}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !setup) close();
      }}
    >
      {children}
    </dialog>
  );
}

export interface AppShellProps {
  page: Page;
  go: Navigate;
  name: string;
  theme: string;
  children: ReactNode;
  status: string;
  stop: () => void;
  panel: () => void;
  setup: () => void;
  review?: () => void;
}
export default function AppShell({
  page,
  go,
  name,
  theme,
  children,
  status,
  stop,
  panel,
  setup,
  review,
}: AppShellProps) {
  const [menu, setMenu] = useState(false);
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    main.current?.scrollTo(0, 0);
    setMenu(false);
  }, [page]);
  return (
    <div className="vs-shell" data-theme={theme}>
      <a className="skip" href="#workspace">
        Skip to workspace
      </a>
      <aside className="sidebar">
        <button className="brand" aria-label="Voicela home" onClick={() => go("Dashboard")}>
          <Logo />
        </button>
        <nav aria-label="Workspace">
          {(Object.keys(pages) as Page[]).map((key) => {
            const Icon = pages[key];
            return (
              <button
                title={key}
                key={key}
                aria-label={key}
                aria-current={page === key ? "page" : undefined}
                onClick={() => go(key)}
              >
                <Icon />
                <span>{key}</span>
                {key === "Agent" && review && <i />}
              </button>
            );
          })}
        </nav>
        <div className="side-bottom">
          {review && (
            <button className="glass pending" onClick={review} title="Review action">
              <Sparkles />
              <span>Review action</span>
            </button>
          )}
          {status ? (
            <button className="glass stop" onClick={stop} title="Stop microphone and cancel task">
              <Square fill="currentColor" />
              <span>
                {status}
                <small>Stop & cancel</small>
              </span>
            </button>
          ) : (
            <button className="glass" onClick={panel} title="Floating voice panel">
              <AudioLines />
              <span>
                Voice panel<small>Open floating controls</small>
              </span>
            </button>
          )}
          <button
            className="profile"
            title="Profile & preferences"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            <b>{name ? name[0].toUpperCase() : <UserRound />}</b>
            <span>{name || "My profile"}</span>
            <ChevronDown />
          </button>
          {menu && (
            <>
              <button className="dismiss" aria-label="Close menu" onClick={() => setMenu(false)} />
              <div
                className="profile-menu"
                onKeyDown={(e) => {
                  if (e.key === "Escape") setMenu(false);
                }}
                onClick={() => setMenu(false)}
              >
                <button onClick={() => go("Settings")}>
                  <Settings2 />
                  Preferences
                </button>
                <button onClick={setup}>
                  <CircleHelp />
                  Guided setup
                </button>
                <button onClick={panel}>
                  <PanelsTopLeft />
                  Voice panel
                </button>
              </div>
            </>
          )}
        </div>
      </aside>
      <main ref={main} id="workspace" tabIndex={-1}>
        <div className="content">{children}</div>
      </main>
    </div>
  );
}
