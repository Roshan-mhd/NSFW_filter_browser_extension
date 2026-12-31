import { useEffect, useState } from "react";
import "./style.css";

const filters = [
  {
    id: "images",
    title: "Image filtering",
    description: "Scan images, GIFs, and video frames",
    icon: "image_filter_icon.png",
  },
  {
    id: "text",
    title: "Text filtering",
    description: "Swap sensitive terms for silly words",
    icon: "text_filter_icon.png",
  },
];

function App() {
  const [enabled, setEnabled] = useState({ images: true, text: true });

  useEffect(() => {
    if (typeof chrome === "undefined" || !chrome.storage?.local) return;

    chrome.storage.local.get(
      { imageFilteringEnabled: true, textFilteringEnabled: true },
      (settings) => {
        setEnabled({
          images: settings.imageFilteringEnabled !== false,
          text: settings.textFilteringEnabled !== false,
        });
      },
    );

    const handleStorageChange = (changes, areaName) => {
      if (areaName !== "local") return;
      setEnabled((current) => ({
        images:
          changes.imageFilteringEnabled?.newValue ?? current.images,
        text: changes.textFilteringEnabled?.newValue ?? current.text,
      }));
    };
    chrome.storage.onChanged.addListener(handleStorageChange);
    return () => chrome.storage.onChanged.removeListener(handleStorageChange);
  }, []);

  function toggleFilter(id) {
    setEnabled((current) => {
      const next = { ...current, [id]: !current[id] };
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        const settingName = id === "images" ? "imageFilteringEnabled" : "textFilteringEnabled";
        chrome.storage.local.set({ [settingName]: next[id] }, () => {
          if (chrome.runtime.lastError) {
            console.error("Could not save the filtering preference.", chrome.runtime.lastError);
          }
        });
      }
      return next;
    });
  }

  return (
    <main className="popup">
      <header className="topbar">
        <div className="brand">
          <img className="brand-mark" src="logo_icon.png" alt="" />
          <div className="brand-copy">
            <span className="brand-name">Thirst Trap</span>
            <span className="brand-label">NSFW FILTER</span>
          </div>
        </div>
      </header>

      <section className="intro">
        <p className="eyebrow">BEHAVE, YOURSELF</p>
        <h1>You dont need to see those .</h1>
      </section>

      <section className="settings" aria-labelledby="settings-title">
        <div className="section-heading">
          <h2 id="settings-title">Filtering preferences</h2>
        </div>

        <div className="filter-list">
          {filters.map((filter) => (
            <div className="filter-row" key={filter.id}>
              <div className={`filter-icon ${filter.id}`}>
                <img src={filter.icon} alt="" />
              </div>
              <div className="filter-copy">
                <h3>{filter.title}</h3>
                <p>{filter.description}</p>
              </div>
              <button
                type="button"
                className={`switch${enabled[filter.id] ? " is-on" : ""}`}
                role="switch"
                aria-checked={enabled[filter.id]}
                aria-label={filter.title}
                onClick={() => toggleFilter(filter.id)}
              >
                <span className="switch-thumb" />
              </button>
            </div>
          ))}
        </div>
      </section>
      <p className="scan-note">
        Text checks use a local English keyword list; editable fields and code
        are left alone.{" "}
        Unchecked visuals stay blurred during scanning. Detected media is
        covered with your meme. Some protected video streams may not allow
        frame scanning.
      </p>
    </main>
  );
}

export default App;
