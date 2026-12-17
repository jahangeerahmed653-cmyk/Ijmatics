/* Ijmatics Smart MCQ — additive dashboard module */
(() => {
  "use strict";
  const API = "https://ijmatics-email-scheduler.jahangeerahmedu.workers.dev/api/mcq";
  const $ = id => document.getElementById(id);
  let previewQuestions = [];
  let reviewedQuestions = [];

  const escapeText = value => String(value ?? "");
  function setStatus(id, message, bad = false) {
    const node = $(id);
    if (!node) return;
    node.textContent = message;
    node.style.color = bad ? "#b3261e" : "var(--teal-dark,#007b83)";
  }
  async function callApi(action, payload = {}) {
    if (typeof auth === "undefined" || !auth.currentUser) throw new Error("Please sign in again.");
    const token = await auth.currentUser.getIdToken();
    const response = await fetch(API, {
      method: "POST",
      headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...payload })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) throw new Error(data.error || "Smart MCQ request failed.");
    return data;
  }
  function isAdmin() {
    const user = (typeof signedInUser !== "undefined" && signedInUser) || (typeof auth !== "undefined" && auth.currentUser);
    return !!user && user.emailVerified === true &&
      String(user.email || "").toLowerCase() === "jahangeerahmedu@gmail.com";
  }
  function questionCard(q, index, editable) {
    const card = document.createElement("div");
    card.className = "card";
    card.style.cssText = "margin:8px 0;padding:12px";
    const heading = document.createElement("strong");
    heading.textContent = "Question " + (index + 1);
    card.append(heading);
    const question = document.createElement(editable ? "textarea" : "p");
    question.className = editable ? "field" : "";
    question.value = q.question || "";
    if (!editable) question.textContent = q.question || "";
    else { question.rows = 2; question.dataset.field = "question"; }
    card.append(question);
    const options = Array.isArray(q.options) ? q.options : [];
    options.forEach((value, n) => {
      const line = document.createElement("div");
      line.style.margin = "6px 0";
      const label = document.createElement("label");
      label.textContent = String.fromCharCode(65 + n) + ". ";
      line.append(label);
      if (editable) {
        const input = document.createElement("input");
        input.className = "field";
        input.value = value || "";
        input.dataset.option = String(n);
        line.append(input);
      } else {
        const text = document.createElement("span");
        text.textContent = value || "";
        line.append(text);
      }
      card.append(line);
    });
    if (editable) {
      const answerLabel = document.createElement("label");
      answerLabel.textContent = "Correct answer";
      answerLabel.style.display = "block";
      answerLabel.style.marginTop = "8px";
      const select = document.createElement("select");
      select.className = "field";
      select.dataset.field = "answer";
      [["", "Not provided — select after checking"], ["A","A"],["B","B"],["C","C"],["D","D"]].forEach(([value,label]) => {
        const option = document.createElement("option");
        option.value = value; option.textContent = label; select.append(option);
      });
      select.value = ["A","B","C","D"].includes(q.answer) ? q.answer : "";
      answerLabel.append(select); card.append(answerLabel);
      const expLabel = document.createElement("label");
      expLabel.textContent = "Explanation";
      expLabel.style.display = "block"; expLabel.style.marginTop = "8px";
      const exp = document.createElement("textarea");
      exp.className = "field"; exp.rows = 2; exp.value = q.explanation || "";
      exp.dataset.field = "explanation";
      expLabel.append(exp); card.append(expLabel);
    } else {
      const answer = document.createElement("p");
      answer.textContent = "Answer: " + (q.answer || "Not provided — verify manually");
      card.append(answer);
      if (q.explanation) {
        const exp = document.createElement("p");
        exp.textContent = "Explanation: " + q.explanation;
        card.append(exp);
      }
    }
    return card;
  }
  function renderEditablePreview() {
    const host = $("sm-preview");
    host.replaceChildren();
    previewQuestions.forEach((q, i) => host.append(questionCard(q, i, true)));
    $("sm-load-preview").disabled = !previewQuestions.length;
  }
  function readEditableQuestions(hostId) {
    const host = $(hostId);
    return [...host.querySelectorAll(".card")].map(card => ({
      question: card.querySelector('[data-field="question"]').value.trim(),
      options: [0,1,2,3].map(n => card.querySelector('[data-option="' + n + '"]').value.trim()),
      answer: card.querySelector('[data-field="answer"]').value || null,
      explanation: card.querySelector('[data-field="explanation"]').value.trim()
    }));
  }
  function loadIntoExistingEditor(questions) {
    if (!questions.length) throw new Error("There are no questions to load.");
    const missing = questions.filter(q => !["A","B","C","D"].includes(q.answer));
    if (missing.length) throw new Error(missing.length + " question(s) have no confirmed answer. Select the correct answers in the preview first.");
    if (typeof window.addAdminQuestion !== "function") throw new Error("The existing MCQ editor is unavailable. Open the Admin dashboard first.");
    const host = $("admin-test-questions");
    if (!host) throw new Error("Could not find the existing test editor.");
    if (host.querySelectorAll(":scope>.card").length && !confirm("Add these questions to the existing editor? Current question cards will be kept.")) return;
    questions.forEach(q => {
      window.addAdminQuestion();
      const card = host.lastElementChild;
      card.querySelector('[data-q="text"]').value = q.question;
      q.options.forEach((value, n) => { card.querySelector('[data-opt="' + n + '"]').value = value; });
      card.querySelector('[data-q="answer"]').value = String("ABCD".indexOf(q.answer));
      card.querySelector('[data-q="explanation"]').value = q.explanation || "";
    });
    window.showPage("admin-dashboard");
    $("admin-test-title").scrollIntoView({ behavior: "smooth", block: "center" });
    if ($("admin-test-title") && !$("admin-test-title").value) $("admin-test-title").value = "Smart MCQ Practice Test";
    if ($("s1-edit-label")) $("s1-edit-label").textContent = "Smart MCQ questions loaded. Check subject, chapter, title and every answer before publishing.";
  }
  async function submitStudent() {
    const text = $("sm-student-text").value.trim();
    if (!text) return setStatus("sm-student-status", "Paste your MCQs first.", true);
    $("sm-submit").disabled = true;
    setStatus("sm-student-status", "Parsing and submitting for administrator review…");
    try {
      const result = await callApi("submit", { text });
      $("sm-student-text").value = "";
      setStatus("sm-student-status", result.message + " Questions: " + result.count + ".");
    } catch (e) { setStatus("sm-student-status", e.message, true); }
    finally { $("sm-submit").disabled = false; }
  }
  async function parseAdmin() {
    const text = $("sm-admin-text").value.trim();
    if (!text) return setStatus("sm-admin-status", "Paste MCQs first.", true);
    $("sm-parse").disabled = true;
    setStatus("sm-admin-status", "AI is extracting questions and checking the structure…");
    try {
      const result = await callApi("parse", { text });
      previewQuestions = result.questions || [];
      renderEditablePreview();
      setStatus("sm-admin-status", previewQuestions.length + " question(s) extracted. Check every question, option and answer.");
    } catch (e) { setStatus("sm-admin-status", e.message, true); }
    finally { $("sm-parse").disabled = false; }
  }
  async function refreshSubmissions() {
    const host = $("sm-pending-list");
    host.textContent = "Loading submissions…";
    try {
      const result = await callApi("pending");
      host.replaceChildren();
      if (!result.submissions.length) { host.textContent = "No pending student submissions."; return; }
      result.submissions.forEach(item => {
        const card = document.createElement("div");
        card.className = "card"; card.style.margin = "8px 0";
        const title = document.createElement("strong");
        title.textContent = item.displayName + " — " + item.count + " MCQ(s)";
        const email = document.createElement("p"); email.textContent = item.email;
        const date = document.createElement("small"); date.textContent = item.createdAt ? new Date(item.createdAt).toLocaleString() : "";
        const review = document.createElement("button"); review.type = "button"; review.className = "btn btn-secondary";
        review.textContent = "Review submission";
        review.onclick = () => showSubmission(item);
        card.append(title, email, date, review); host.append(card);
      });
    } catch (e) { host.textContent = e.message; }
  }
  function showSubmission(item) {
    reviewedQuestions = (item.questions || []).map(q => ({...q}));
    const host = $("sm-review-preview"); host.replaceChildren();
    const heading = document.createElement("h4"); heading.textContent = "Review from " + item.displayName;
    host.append(heading);
    const raw = document.createElement("details");
    const summary = document.createElement("summary"); summary.textContent = "View original pasted text";
    const pre = document.createElement("pre"); pre.style.cssText = "white-space:pre-wrap;overflow-wrap:anywhere";
    pre.textContent = item.rawText || "";
    raw.append(summary, pre); host.append(raw);
    reviewedQuestions.forEach((q, i) => host.append(questionCard(q, i, true)));
    const actions = document.createElement("div"); actions.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;margin-top:10px";
    const approve = document.createElement("button"); approve.className = "btn"; approve.textContent = "Approve submission";
    const reject = document.createElement("button"); reject.className = "btn btn-secondary"; reject.textContent = "Reject submission";
    approve.onclick = () => reviewDecision(item.id, "approve");
    reject.onclick = () => reviewDecision(item.id, "reject");
    actions.append(approve, reject); host.append(actions);
  }
  async function reviewDecision(id, action) {
    const questions = readEditableQuestions("sm-review-preview");
    if (action === "approve" && !confirm("Approve this submission for admin test-editor review? It will NOT publish a test.")) return;
    if (action === "reject" && !confirm("Reject this student submission?")) return;
    try {
      const result = await callApi(action, { id, ...(action === "approve" ? { questions } : {}) });
      if (action === "approve") {
        const edited = questions;
        const hasAll = edited.length && edited.every(q => q.question && q.options.every(Boolean));
        if (hasAll) {
          reviewedQuestions = edited;
          previewQuestions = edited;
          $("sm-preview").replaceChildren();
          previewQuestions.forEach((q, i) => $("sm-preview").append(questionCard(q, i, true)));
          $("sm-load-preview").disabled = false;
        }
        $("sm-admin-status").textContent = result.message + " Check the question answers before loading.";
      }
      $("sm-review-preview").textContent = result.message;
      await refreshSubmissions();
    } catch (e) { $("sm-review-preview").textContent = e.message; }
  }
  function init() {
    if (!$("page-smart-mcq")) return;
    const admin = isAdmin();
    $("smart-mcq-admin-card").style.display = admin ? "" : "none";
    $("smart-mcq-review-card").style.display = admin ? "" : "none";
    $("smart-mcq-student-card").style.display = admin ? "none" : "";
    if ($("page-smart-mcq").dataset.smartMcqReady) return;
    $("page-smart-mcq").dataset.smartMcqReady = "1";
    $("sm-submit").addEventListener("click", submitStudent);
    $("sm-parse").addEventListener("click", parseAdmin);
    $("sm-load-preview").addEventListener("click", () => {
      try { loadIntoExistingEditor(readEditableQuestions("sm-preview")); }
      catch (e) { setStatus("sm-admin-status", e.message, true); }
    });
    $("sm-open-tests").addEventListener("click", () => {
      if (!isAdmin()) return;
      window.showPage("admin-dashboard");
      $("admin-test-title").scrollIntoView({ behavior: "smooth", block: "center" });
    });
    $("sm-refresh").addEventListener("click", refreshSubmissions);
    if (admin) refreshSubmissions();
  }
  const previousShowPage = window.showPage;
  if (typeof previousShowPage === "function") {
    window.showPage = function(name) {
      previousShowPage.apply(this, arguments);
      if (name === "smart-mcq") init();
    };
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
  if (typeof auth !== "undefined" && typeof auth.onAuthStateChanged === "function") {
    auth.onAuthStateChanged(() => {
      const page = $("page-smart-mcq");
      if (page && page.classList.contains("show")) init();
    });
  }
})();
