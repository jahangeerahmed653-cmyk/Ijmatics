/* Ijmatics single-student ThirtyTutors embed.
   The tutor runs on a separate self-hosted server. This file contains no secrets. */
(function () {
  "use strict";
  const page = document.getElementById("page-thirtytutors");
  if (!page) return;
  const frame = document.getElementById("ijm-thirtytutors-frame");
  const status = document.getElementById("ijm-thirtytutors-status");
  const openButton = document.getElementById("ijm-thirtytutors-open");
  const reloadButton = document.getElementById("ijm-thirtytutors-reload");

  function getTutorUrl() {
    const raw = String(window.IJM_THIRTYTUTORS_URL || "").trim();
    if (!raw) return null;
    let url;
    try { url = new URL(raw); } catch (_) { throw new Error("Tutor server URL is invalid."); }
    const localHost = ["localhost", "127.0.0.1"].includes(url.hostname);
    if (url.protocol !== "https:" && !(localHost && url.protocol === "http:")) {
      throw new Error("Tutor server must use HTTPS (localhost is allowed for local testing).");
    }
    if (url.username || url.password) throw new Error("Do not put credentials in the tutor URL.");
    return url.href.replace(/\/$/, "");
  }

  function connect() {
    let url;
    try { url = getTutorUrl(); }
    catch (error) {
      status.textContent = error.message;
      status.className = "notice";
      return;
    }
    if (!url) {
      status.textContent = "ThirtyTutors server abhi configure nahi hua. Pehle self-hosted server deploy karein, phir thirtytutors-config.js mein uska HTTPS URL set karein. Koi API key is file mein nahi dalni.";
      status.className = "notice";
      return;
    }
    frame.setAttribute("allow", "microphone; autoplay");
    frame.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
    frame.src = url + "/";
    frame.hidden = false;
    frame.style.display = "block";
    status.textContent = "ThirtyTutors server load ho raha hai. Microphone permission sirf tutor use karte waqt dein.";
    status.className = "notice";
    openButton.hidden = true;
    reloadButton.hidden = false;
  }

  openButton?.addEventListener("click", connect);
  reloadButton?.addEventListener("click", () => {
    if (frame.src) frame.src = frame.src;
  });
  window.addEventListener("message", (event) => {
    // Deliberately do not accept commands or tokens from the embedded origin.
    if (event.source === frame.contentWindow) {
      console.info("ThirtyTutors frame message received; no privileged action taken.");
    }
  });
})();
