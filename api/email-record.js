import { allowMethod, cleanText, handleError, json, participantAuth, rateLimit, rpc, sha256, validateOrigin } from "./_lib.js";

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>'"]/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;",
  })[char]);
}

function validEmail(value) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function copyFor(language) {
  if (language === "en") return {
    subject: "Your HKU I-School Pitch Challenge results",
    title: "Your Pitch Challenge record",
    code: "Anonymous code",
    round: "Round",
    idea: "Idea",
    score: "Score",
    feedback: "Feedback",
    footer: "This email was requested from the HKU I-School Info Day Pitch Challenge.",
  };
  if (language === "zh-Hant") return {
    subject: "你的 HKU I-School Pitch Challenge 結果",
    title: "你的 Pitch Challenge 記錄",
    code: "匿名編號",
    round: "第",
    idea: "Idea",
    score: "分數",
    feedback: "Feedback",
    footer: "這封電郵由你在 HKU I-School Info Day Pitch Challenge 中提出寄送。",
  };
  return {
    subject: "你的 HKU I-School Pitch Challenge 结果",
    title: "你的 Pitch Challenge 记录",
    code: "匿名编号",
    round: "第",
    idea: "Idea",
    score: "分数",
    feedback: "Feedback",
    footer: "这封邮件由你在 HKU I-School Info Day Pitch Challenge 中请求发送。",
  };
}

function renderEmail(record) {
  const copy = copyFor(record.interfaceLanguage);
  const submissions = Array.isArray(record.submissions) ? record.submissions : [];
  const sections = submissions.map((item) => {
    const feedback = Array.isArray(item.feedback) ? item.feedback : [];
    return `<section style="margin:20px 0;padding:20px;border:1px solid #d8dfd9;border-radius:16px;background:#fff">
      <h2 style="margin:0 0 12px;color:#153b33">${escapeHtml(copy.round)} ${escapeHtml(item.round)} · ${escapeHtml(copy.score)} ${escapeHtml(item.score)}/100</h2>
      <p style="margin:0 0 6px;color:#718078;font-size:12px;font-weight:700;text-transform:uppercase">${escapeHtml(copy.idea)}</p>
      <p style="margin:0 0 16px;color:#304b44;line-height:1.6;white-space:pre-wrap">${escapeHtml(item.pitch)}</p>
      ${feedback.length ? `<p style="margin:0 0 6px;color:#718078;font-size:12px;font-weight:700;text-transform:uppercase">${escapeHtml(copy.feedback)}</p><ol style="margin:0;padding-left:22px;color:#304b44;line-height:1.7">${feedback.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ol>` : ""}
    </section>`;
  }).join("");
  const html = `<div style="background:#f6f5ef;padding:28px 16px;font-family:Arial,sans-serif"><main style="max-width:640px;margin:auto"><p style="color:#58736b;font-weight:700;letter-spacing:.08em">VENTURE ENGINEERING LAB</p><h1 style="color:#153b33">${escapeHtml(copy.title)}</h1><p style="color:#58736b">${escapeHtml(copy.code)}: <strong>${escapeHtml(record.shortCode)}</strong></p>${sections}<p style="margin-top:24px;color:#718078;font-size:12px;line-height:1.5">${escapeHtml(copy.footer)}</p></main></div>`;
  const text = [copy.title, `${copy.code}: ${record.shortCode}`, ...submissions.flatMap((item) => [
    `${copy.round} ${item.round} · ${copy.score}: ${item.score}/100`,
    `${copy.idea}: ${item.pitch}`,
    ...(Array.isArray(item.feedback) ? item.feedback.map((line, index) => `${copy.feedback} ${index + 1}: ${line}`) : []),
  ]), copy.footer].join("\n\n");
  return { subject: copy.subject, html, text };
}

export default async function handler(request, response) {
  if (!allowMethod(request, response, ["POST"])) return;
  try {
    validateOrigin(request);
    await rateLimit(request, "email_record", 4, 3600);
    const auth = participantAuth(request);
    const email = cleanText(request.body?.email, 254).toLowerCase();
    const outreachConsent = request.body?.outreachConsent === true;
    if (!validEmail(email)) {
      const error = new Error("Please enter a valid email address.");
      error.status = 400;
      throw error;
    }
    if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) {
      const error = new Error("Email delivery is not configured yet.");
      error.status = 424;
      throw error;
    }

    const recordResult = await rpc("get_participant_email_record", {
      p_participant_id: auth.participantId,
      p_session_token_hash: auth.tokenHash,
    });
    const record = Array.isArray(recordResult) ? recordResult[0] : recordResult;
    if (!record?.shortCode) throw new Error("Completed participant record not found");
    const content = renderEmail(record);
    const sendResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      signal: AbortSignal.timeout(12_000),
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `pitch-record/${auth.participantId}/${sha256(email).slice(0, 20)}`,
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM,
        to: [email],
        subject: content.subject,
        html: content.html,
        text: content.text,
      }),
    });
    const sendResult = await sendResponse.json().catch(() => ({}));
    if (!sendResponse.ok || !sendResult.id) {
      const error = new Error(sendResult.message || "Email provider rejected the request");
      error.status = 502;
      throw error;
    }

    await rpc("save_participant_email", {
      p_participant_id: auth.participantId,
      p_session_token_hash: auth.tokenHash,
      p_email: email,
      p_outreach_consent: outreachConsent,
      p_provider_message_id: cleanText(sendResult.id, 160),
    });
    await rpc("record_experiment_event", {
      p_participant_id: auth.participantId,
      p_session_token_hash: auth.tokenHash,
      p_event_name: "record_emailed",
      p_event_data: { outreachConsent },
    }).catch(() => {});
    json(response, 200, { sent: true });
  } catch (error) {
    handleError(response, error);
  }
}
