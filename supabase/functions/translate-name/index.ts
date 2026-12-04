import { corsHeaders, getFunctionClients, jsonResponse, requireCoordinator } from "../_shared/invitations.ts";

// Traduz o nome de uma habilidade do português para inglês e espanhol (DeepL). Só a coordenação chama, e só
// o texto do nome sai do sistema. Sem tradução disponível, devolve vazio e a tela usa o nome em português.
const MAX_LENGTH = 200;

// Chaves do plano gratuito terminam em ":fx" e usam outro endereço.
function deeplUrl(key: string) {
  return key.endsWith(":fx") ? "https://api-free.deepl.com/v2/translate" : "https://api.deepl.com/v2/translate";
}

async function translate(key: string, text: string, target: "EN-US" | "ES") {
  const response = await fetch(deeplUrl(key), {
    method: "POST",
    headers: { Authorization: `DeepL-Auth-Key ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text: [text], source_lang: "PT", target_lang: target }),
  });
  if (!response.ok) return null;
  const data = await response.json();
  const translated = data?.translations?.[0]?.text;
  return typeof translated === "string" && translated.trim() ? translated.trim() : null;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);

  const clients = getFunctionClients(request);
  if ("error" in clients) return clients.error;
  const authorization = await requireCoordinator(clients.accessToken, clients.authClient, clients.adminClient);
  if (authorization.error || !authorization.user) return authorization.error!;

  let payload: { text?: unknown };
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: "invalid_json" }, 400);
  }
  const text = typeof payload.text === "string" ? payload.text.trim() : "";
  if (!text || text.length > MAX_LENGTH) return jsonResponse({ error: "invalid_text" }, 400);

  const key = Deno.env.get("DEEPL_API_KEY");
  if (!key) return jsonResponse({ en: null, es: null, error: "translation_not_configured" });

  try {
    const [en, es] = await Promise.all([translate(key, text, "EN-US"), translate(key, text, "ES")]);
    return jsonResponse({ en, es });
  } catch {
    return jsonResponse({ en: null, es: null, error: "translation_failed" });
  }
});
