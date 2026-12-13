import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const themes: Record<string, string> = {
  "food-drink": "Food & drink",
  introductions: "Introductions & conversation",
  "people-family": "People & family",
  "home-belongings": "Home & belongings",
  "hobbies-interests": "Hobbies & interests",
  "time-routines": "Time & routines",
  "travel-directions": "Travel & directions",
  transport: "Transport",
  "places-countries": "Places & countries",
  shopping: "Shopping",
  "weather-seasons": "Weather & seasons",
  "nature-animals": "Nature & animals",
  "school-work": "School & work",
  "feelings-health": "Feelings & health",
};

type ShareRequest = {
  friendIds: string[];
  date: string;
  themeId: string;
  correct: number;
  total: number;
};

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}[character]!));

function parseShareRequest(value: unknown): ShareRequest | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  const date = body.date;
  const themeId = body.themeId;
  const correct = body.correct;
  const total = body.total;
  const friendIds = body.friendIds;
  if (
    typeof date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(Date.parse(`${date}T00:00:00.000Z`)) ||
    new Date(`${date}T00:00:00.000Z`).toISOString().slice(0, 10) !== date ||
    typeof themeId !== "string" ||
    !Object.hasOwn(themes, themeId) ||
    !Number.isInteger(correct) ||
    !Number.isInteger(total) ||
    Number(correct) < 0 ||
    Number(total) < 1 ||
    Number(total) > 200 ||
    Number(correct) > Number(total) ||
    !Array.isArray(friendIds) ||
    friendIds.length < 1 ||
    friendIds.length > 20 ||
    !friendIds.every(id => typeof id === "string" && UUID.test(id))
  ) return null;

  const requestedDay = Math.floor(Date.parse(`${date}T00:00:00.000Z`) / 86_400_000);
  const utcDay = Math.floor(Date.now() / 86_400_000);
  if (Math.abs(requestedDay - utcDay) > 1) return null;

  return {
    friendIds: [...new Set(friendIds as string[])],
    date,
    themeId,
    correct: Number(correct),
    total: Number(total),
  };
}

function emailContent(appUrl: string, share: ShareRequest) {
  const themeTitle = themes[share.themeId]!;
  const accuracy = Math.round(share.correct / share.total * 100);
  return {
    subject: `I beat today’s ${themeTitle} Romaji challenge!`,
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#172554">
      <p>Hello,</p>
      <p>I got ${share.correct} correct out of ${share.total} questions in today’s <strong>${escapeHtml(themeTitle)}</strong> Romaji challenge (${accuracy}% accuracy).</p>
      <p>Can you beat my score? Try today’s Daily Romaji Recall challenge:</p>
      <p><a href="${escapeHtml(appUrl)}" style="display:inline-block;background:#172554;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:bold">Try today’s challenge</a></p>
      <p style="color:#64748b;font-size:13px">You received this because you are friends in Kaishi Japanese. Turn off friend-request emails in Settings to stop receiving these messages.</p>
    </div>`,
  };
}

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return Response.json({ error: "POST is required." }, { status: 405, headers: cors });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const appUrlSetting = Deno.env.get("KAISHI_APP_URL");
    const from = Deno.env.get("KAISHI_FROM_EMAIL");
    if (!supabaseUrl || !anonKey || !serviceKey || !resendKey || !appUrlSetting || !from) {
      throw new Error("Challenge email service configuration is incomplete.");
    }
    const appUrl = new URL(appUrlSetting);
    if (appUrl.protocol !== "https:") throw new Error("Challenge email app URL must use HTTPS.");

    const authHeader = request.headers.get("Authorization");
    if (!authHeader) return Response.json({ error: "Authentication required." }, { status: 401, headers: cors });
    const caller = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
    const { data: auth, error: authError } = await caller.auth.getUser();
    if (authError || !auth.user?.id) return Response.json({ error: "Authentication required." }, { status: 401, headers: cors });

    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return Response.json({ error: "The challenge share request must be valid JSON." }, { status: 400, headers: cors });
    }
    const share = parseShareRequest(payload);
    if (!share) return Response.json({ error: "The challenge share request is invalid or expired." }, { status: 400, headers: cors });

    const admin = createClient(supabaseUrl, serviceKey);
    let sent = 0;
    let skipped = 0;
    let failed = 0;
    const uniqueFriendIds = [...new Set(share.friendIds)];
    for (const friendId of uniqueFriendIds) {
      const { data: relationship, error: relationshipError } = await admin
        .from("kaishi_friend_requests")
        .select("id")
        .eq("status", "accepted")
        .or(`and(sender_id.eq.${auth.user.id},recipient_id.eq.${friendId}),and(sender_id.eq.${friendId},recipient_id.eq.${auth.user.id})`)
        .limit(1)
        .maybeSingle();
      if (relationshipError) throw new Error("Friendship could not be verified.");
      if (!relationship) { skipped++; continue; }

      const { data: preference, error: preferenceError } = await admin
        .from("kaishi_notification_preferences")
        .select("friend_request_email")
        .eq("user_id", friendId)
        .maybeSingle();
      if (preferenceError) throw new Error("Friend email preferences could not be checked.");
      if (preference?.friend_request_email === false) { skipped++; continue; }

      const { data: recipientData, error: recipientError } = await admin.auth.admin.getUserById(friendId);
      if (recipientError) throw new Error("Friend account could not be verified.");
      const recipientEmail = recipientData.user?.email;
      if (!recipientEmail) { skipped++; continue; }

      const campaignKey = `romaji-daily:${auth.user.id}:${share.date}`;
      const templateKey = "romaji_daily_challenge_share";
      let logId: string | null = null;
      const { data: log, error: logError } = await admin
        .from("kaishi_email_send_log")
        .insert({ recipient_id: friendId, sent_by: auth.user.id, template_key: templateKey, campaign_key: campaignKey })
        .select("id")
        .maybeSingle();
      if (logError?.code === "23505") {
        const { data: prior, error: priorError } = await admin
          .from("kaishi_email_send_log")
          .select("id,status")
          .eq("recipient_id", friendId)
          .eq("template_key", templateKey)
          .eq("campaign_key", campaignKey)
          .maybeSingle();
        if (priorError) throw new Error("Challenge email history could not be checked.");
        if (prior?.status === "failed") {
          const { data: retry, error: retryError } = await admin
            .from("kaishi_email_send_log")
            .update({ status: "attempting", error_message: null })
            .eq("id", prior.id)
            .eq("status", "failed")
            .select("id")
            .maybeSingle();
          if (retryError) throw new Error("A previous challenge email could not be retried.");
          logId = retry?.id || null;
        }
        if (!logId) { skipped++; continue; }
      } else if (logError || !log) {
        throw new Error("Challenge email could not be queued.");
      } else {
        logId = log.id;
      }

      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to: [recipientEmail],
          ...emailContent(appUrl.href, share),
        }),
      });
      const providerResponse = await response.json().catch(() => ({}));
      if (!response.ok) {
        const { error: updateError } = await admin.from("kaishi_email_send_log")
          .update({ status: "failed", error_message: `Resend ${response.status}` })
          .eq("id", logId);
        if (updateError) throw new Error("Email delivery failed and could not be recorded.");
        failed++;
        continue;
      }

      const { error: updateError } = await admin.from("kaishi_email_send_log")
        .update({ status: "sent", resend_message_id: providerResponse?.id || null, sent_at: new Date().toISOString() })
        .eq("id", logId);
      if (updateError) throw new Error("Email was accepted but delivery status could not be recorded.");
      sent++;
    }

    return Response.json({ sent, skipped, failed }, { headers: cors });
  } catch (error) {
    return Response.json({ error: String(error instanceof Error ? error.message : error) }, { status: 500, headers: cors });
  }
});
