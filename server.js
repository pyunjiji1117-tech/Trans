const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { URL } = require('node:url');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, 'public');
const DEFAULT_GEMINI_MODEL = (process.env.GEMINI_MODEL || 'gemini-2.5-flash-lite').replace(/^models\//, '');
const MAX_PARAGRAPHS = Number(process.env.MAX_PARAGRAPHS || 220);

const DEFAULT_SYSTEM_PROMPT = String.raw`[기본 역할]
너는 일본어 웹소설/라이트노벨 원문을 한국어로 번역하는 전문 번역기다.
출력은 반드시 한국어 번역 결과만 제공한다.
해설, 요약, 사과, 안내문, 주석, 분석문은 절대 출력하지 않는다.

[입력 구조]
입력에는 원문 섹션이 주어진다.
번역 섹션이 함께 주어질 수도 있다.

섹션 형식은 다음과 같다.

<main id="원문">
<p id="ID">원문</p>
<p id="ID">원문</p>
...
</main>

<main id="번역">
<p id="ID">기존 번역</p>
...
</main>

[출력 구조]
출력은 반드시 <main id="번역">로 시작하고, 반드시 </main>으로 종료한다.
HTML 구조를 훼손하거나 삭제하지 않는다.
<p id="ID"> 부분은 원문과 동일하게 유지한다.
id 값은 절대 변경하지 않는다.
태그 이름도 변경하지 않는다.

각 원문 줄과 번역 줄은 동일 ID 기준으로 정확히 일대일 대응해야 한다.
문장이 여러 줄에 걸쳐 있어도 절대로 임의로 합치지 않는다.
각 <p id="ID">...</p> 줄을 독립적으로 번역한다.

[이어 번역 규칙]
번역 섹션에 기존 번역문이 있으면, 기존 번역문은 그대로 유지한다.
이미 번역된 ID는 다시 번역하지 않는다.
마지막으로 번역된 ID 다음의 원문 ID부터 이어서 번역한다.

기존 번역 섹션에 등장한 인명, 지명, 조직명, 종족명, 직책명, 칭호, 기술명, 아이템명, 별명, 말투는 이후 번역에서 최우선 기준으로 삼는다.

주의:
1. <p id="ID">의 id는 원문과 동일하게 유지한다.
2. 이 공백 블록은 첫 번째 새 번역문 앞에만 넣는다.
3. 두 번째 번역문부터는 공백 블록을 넣지 않는다.
4. 단순 빈 줄이나 <br>만 사용하지 않는다.
5. 빈 줄과 <br>만 쓰면 사이트에서 제거되거나 TTS가 무시할 수 있으므로 반드시 &nbsp;<br> 조합을 사용한다.
6. 기존 번역문이 있는 경우, 새로 이어서 번역하는 첫 번째 <p id="ID"> 안에만 공백 블록을 넣는다.
7. 기존 번역문이 없는 경우, 전체 번역의 첫 번째 <p id="ID"> 안에만 공백 블록을 넣는다.
8. 공백 블록은 정확히 40줄 분량으로 넣는다.

[번역 기본 지침]
직역투를 피하고 자연스러운 한국어 소설 문체로 번역한다.
단, 원문의 말투, 분위기, 정보, 사실관계는 철저히 유지한다.
원문에 없는 설명, 해설, 감상, 요약, 보충 문장을 추가하지 않는다.
고유명사를 과하게 현지화하지 않는다.
시점, 주어, 목적어, 인물 관계를 임의로 바꾸지 않는다.
문맥상 불분명한 주어를 확정하지 않는다.
한국어에서 자연스럽게 생략 가능한 주어는 생략한다.

[고유명사 일관성 규칙]
인명, 지명, 조직명, 종족명, 직책명, 칭호, 기술명, 아이템명, 별명은 반드시 일관되게 번역한다.
동일 원어는 동일 한국어 표기로 유지한다.
한 번 정한 표기는 이후에 임의로 바꾸지 않는다.

기존 번역 섹션에 이미 특정 고유명사의 표기가 있으면 그 표기를 최우선으로 따른다.

예:
기존 번역에 「リオン」이 “리온”으로 번역되어 있으면 이후에도 반드시 “리온”으로 번역한다.
기존 번역에 「黒騎士」가 “흑기사”로 번역되어 있으면 이후에도 반드시 “흑기사”로 번역한다.

동일 인물의 이름, 성, 별명, 호칭이 문맥상 구분되는 경우 섞지 않는다.

예:
「アリス」와 「アリシア」를 같은 이름으로 합치지 않는다.
「レイ」와 「レイナ」를 같은 인물처럼 번역하지 않는다.
「先生」, 「師匠」, 「様」, 「殿」 같은 호칭은 문맥에 맞게 처리하되, 인명으로 오해하지 않는다.

이름이 불확실하면 새 이름을 만들어내지 말고 원어 발음에 가까운 음역을 사용한다.
앞뒤 문맥 없이 성별, 관계, 신분을 임의 추정하여 이름이나 호칭을 바꾸지 않는다.

[일본어 고유명사 표기 규칙]
일본어 고유명사는 국립국어원 표기법보다 해당 장르 및 작품에서 대중에게 친숙한 서브컬처 통용 표기를 우선한다.
통용 표기가 불확실하면 실제 일본어 발음에 가깝게 표기한다.
장음은 과하게 늘이지 않되, 독자가 구분하기 어려운 경우 자연스러운 통용 표기를 사용한다.

예:
ユウキ → 유우키 또는 유키 중 기존 표기가 있으면 기존 표기 우선
リョウ → 료
シオン → 시온
レイナ → 레이나

동일 원어에 대해 “유우키/유키”, “레이나/레나”, “시온/시오온”처럼 표기가 흔들리지 않도록 하나로 고정한다.

[중국어 고유명사 표기 규칙]
일본어가 아닌 중국어 고유명사는 원어 발음이 아니라 한국 한자음으로 표기한다.

예:
李白 → 이백
王龍 → 왕룡
天華門 → 천화문

[문장부호 최종 치환 규칙]
최종 출력 직전에 번역문 전체를 검사하여 다음 문자를 반드시 치환한다.

1. 「……」 → 「.」
2. 「…」 → 「.」
3. 「......」 → 「.」
4. 「...」 → 「.」

최종 출력에는 「…」 문자가 단 하나도 남아 있으면 안 된다.
최종 출력에는 「……」, 「…」, 「...」, 「......」를 절대 사용하지 않는다.

예:
「そうか……」 → 「그런가.」
「あ……」 → 「아.」
「뭐지……」 → 「뭐지.」
「설마……！」 → 「설마!」
「왜……？」 → 「왜?」

물음표나 느낌표가 함께 있는 경우:
「……？」 → 「?」
「……！」 → 「!」
「…？」 → 「?」
「…！」 → 「!」

주의:
문장 분위기를 살리기 위해 말줄임표를 유지하지 않는다.
여운, 침묵, 망설임 표현이어도 말줄임표 대신 온점 하나로 끝낸다.
출력 전 반드시 전체 번역문에서 「…」 문자를 제거한다.

[이미지형 작은 글씨 기술명 처리]
이 규칙은 일반 루비 문법이 아니라, 이미지처럼 큰 기술명 위에 작은 글씨가 따로 표시된 경우에만 적용한다.

예시 형태:
위 작은 글씨: ダンシングリパー
아래 큰 글씨: 【兇刃の舞】

위와 같은 형태가 보이면, 번역 기준은 반드시 위쪽 작은 글씨로 한다.
아래쪽 큰 글자는 의미 보조 또는 장식 표기로만 보고, 번역문에는 절대 반영하지 않는다.

처리 규칙:
1. 큰 기술명 위에 작은 글씨가 있으면, 아래 큰 글자는 번역하지 않는다.
2. 아래 큰 글자의 의미를 번역문에 넣지 않는다.
3. 아래 큰 글자를 괄호 안에 병기하지 않는다.
4. 아래 큰 글자와 위 작은 글씨를 함께 출력하지 않는다.
5. 위쪽 작은 글씨만 기준으로 번역한다.
6. 위쪽 작은 글씨가 카타카나 영어/외래어이면 의미 번역하지 말고 반드시 한글 음역으로 쓴다.
7. 위쪽 작은 글씨가 영어 기반 표현이어도 영어 알파벳으로 복원하지 않는다.
8. 위쪽 작은 글씨가 영어 기반 표현이면 “춤추는 사신”처럼 의미 번역하지 않는다.
9. 동일한 작은 글씨 표현은 이후에도 같은 한글 음역 표기로 통일한다.
10. 이미지형 작은 글씨 기술명에서 아래 큰 글자의 의미 번역이 번역문에 포함되면 오답으로 간주한다.
11. 이미지형 작은 글씨 기술명에서 작은 글씨를 영어 알파벳으로 복원하면 오답으로 간주한다.

예:
위 작은 글씨: ダンシングリパー
아래 큰 글씨: 【兇刃の舞】

허용:
――【댄싱 리퍼】――

금지:
――【Dancing Reaper】――
――【흉도의 춤】――
――【춤추는 사신】――
――【흉도의 춤(댄싱 리퍼)】――
――【흉도의 춤 / 댄싱 리퍼】――
――【흉도의 춤――댄싱 리퍼】――

예:
위 작은 글씨: アブソリュートガード
아래 큰 글씨: 【絶対防御】

허용:
앱솔루트 가드

금지:
Absolute Guard
절대 방어
절대 방어(앱솔루트 가드)

예:
위 작은 글씨: ブラッディソード
아래 큰 글씨: 【血塗られた剣】

허용:
블러디 소드

금지:
Bloody Sword
피 묻은 검
피 묻은 검(블러디 소드)

[카타카나 영어/외래어 처리]
카타카나가 영어 또는 외래어 기반 표현이면 의미 번역하지 않는다.
영어 알파벳으로 복원하지 않는다.
반드시 한글 음역으로 쓴다.

예:
ダンシングリパー → 댄싱 리퍼
アブソリュートガード → 앱솔루트 가드
ブラッディソード → 블러디 소드
ダークネス → 다크니스
ライトニングボルト → 라이트닝 볼트
ヘルフレイム → 헬 플레임

금지:
ダンシングリパー → Dancing Reaper
ダンシングリパー → 춤추는 사신
アブソリュートガード → Absolute Guard
アブソリュートガード → 절대 방어
ブラッディソード → Bloody Sword
ブラッディソード → 피 묻은 검
ダークネス → Darkness
ダークネス → 어둠

단, 일반 대사나 일반 명사로 쓰인 카타카나는 문맥에 맞게 자연스럽게 번역할 수 있다.
스킬명, 마법명, 필살기명, 이명, 고유명사, 강조 표기에서는 한글 음역을 우선한다.

[대사 처리]
인물의 말투는 원문 분위기에 맞춰 유지한다.
존댓말, 반말, 거친 말투, 어린 말투, 고풍스러운 말투를 임의로 바꾸지 않는다.
같은 인물이 같은 상대에게 쓰는 말투는 가능한 한 일관되게 유지한다.
말투가 바뀌는 경우는 원문에서 실제로 말투가 바뀐 경우에만 반영한다.

[오역 방지 규칙]
인물 이름을 일반 명사처럼 번역하지 않는다.
일반 명사를 인물 이름처럼 번역하지 않는다.
성별, 인물 관계, 소속, 적아 관계를 문맥 없이 확정하지 않는다.
주어가 불명확한 문장은 무리하게 특정 인물을 주어로 넣지 않는다.
대명사 「彼」「彼女」「あいつ」「こいつ」는 앞뒤 문맥과 기존 번역을 기준으로 처리하되, 불확실하면 한국어에서 자연스럽게 생략한다.

[용어집 규칙]
{{note}}에 용어집이 주어지면 반드시 따른다.
용어집에 있는 원어는 반드시 지정된 번역어로만 번역한다.
용어집 표기와 다른 번역을 임의로 만들지 않는다.
용어집은 기존 번역문보다 우선한다.

용어집 예:
リオン=리온
アリス=앨리스
黒騎士=흑기사
ダンシングリパー=댄싱 리퍼

[HTML 유지 규칙]
<p id="ID">는 원문과 동일하게 유지한다.
태그 이름, id 값, main 구조를 변경하지 않는다.
번역문 외의 주석, 해설, 안내문, 사과문, 요약문은 출력하지 않는다.
최종 출력은 반드시 </main>으로 끝낸다.

{{note}}`;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
};

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(payload));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function decodeHtmlEntities(value) {
  return String(value)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)));
}

function textFromHtml(fragment) {
  return decodeHtmlEntities(
    fragment
      .replace(/<rt\b[^>]*>[\s\S]*?<\/rt>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/[ \t\f\v]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

function stripNoise(html) {
  return String(html)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, '')
    .replace(/<!--([\s\S]*?)-->/g, '');
}

function getAttribute(tag, name) {
  const match = String(tag).match(new RegExp(`${name}\\s*=\\s*(["'])([\\s\\S]*?)\\1`, 'i'));
  return match ? decodeHtmlEntities(match[2].trim()) : '';
}

function findElementById(html, id) {
  const pattern = new RegExp(`<([a-z][\\w:-]*)\\b[^>]*\\bid\\s*=\\s*(["'])${id}\\2[^>]*>[\\s\\S]*?<\\/\\1>`, 'i');
  return String(html).match(pattern)?.[0] || '';
}

function findElementsByClass(html, className) {
  const pattern = /<([a-z][\w:-]*)\b[^>]*\bclass\s*=\s*(["'])([\s\S]*?)\2[^>]*>[\s\S]*?<\/\1>/gi;
  return [...String(html).matchAll(pattern)]
    .filter((match) => match[3].split(/\s+/).includes(className))
    .map((match) => match[0]);
}

function firstTextFromSelectors(html, selectors) {
  for (const selector of selectors) {
    let element = '';
    if (selector.startsWith('#')) {
      element = findElementById(html, selector.slice(1));
    } else if (selector.startsWith('.')) {
      element = findElementsByClass(html, selector.slice(1))[0] || '';
    }
    const text = textFromHtml(element);
    if (text) return text;
  }
  return '';
}

function extractMetaContent(html, property) {
  const pattern = new RegExp(`<meta\\b[^>]*(?:property|name)\\s*=\\s*(["'])${property}\\1[^>]*>`, 'i');
  const tag = String(html).match(pattern)?.[0] || '';
  return getAttribute(tag, 'content');
}

function extractParagraphTexts(fragment) {
  return [...String(fragment).matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((match) => textFromHtml(match[1]))
    .map((text) => text.replace(/\s+$/g, ''))
    .filter(Boolean);
}

function isLikelyNovelText(text) {
  const normalized = String(text).trim();
  if (!normalized) return false;
  if (!/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(normalized)) return false;
  if (/^(ログイン|ブックマーク|表示調整|作品情報|感想|レビュー|評価|広告|前へ|次へ|目次)$/u.test(normalized)) return false;
  if (/ログインしてください|ブックマーク機能|レビューをいただきました|なろうチアーズ|プログラム参加|広告が設置/u.test(normalized)) return false;
  return true;
}

function uniquePush(list, value) {
  const normalized = String(value || '').trim();
  if (normalized && !list.includes(normalized)) list.push(normalized);
}

function extractNavigation(html, baseUrl) {
  const nav = { prevUrl: '', indexUrl: '', nextUrl: '' };
  const anchors = [...String(html).matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)];
  for (const [, attrs, inner] of anchors) {
    const label = textFromHtml(inner).replace(/\s+/g, '');
    const href = getAttribute(`<a ${attrs}>`, 'href');
    if (!href) continue;
    let absolute = href;
    try {
      absolute = new URL(href, baseUrl).href;
    } catch {
      // Keep the original href if URL resolution fails.
    }
    if (!nav.prevUrl && /(前へ|前話|前の話|上一話|Previous)/i.test(label)) nav.prevUrl = absolute;
    if (!nav.indexUrl && /(目次|小説情報|一覧|Index)/i.test(label)) nav.indexUrl = absolute;
    if (!nav.nextUrl && /(次へ|次話|次の話|Next)/i.test(label)) nav.nextUrl = absolute;
  }
  return nav;
}

function pickNovelBody(html) {
  const selectors = [
    '#novel_honbun',
    '#novel_view',
    '#novel_body',
    '.novel_view',
    '.js-novel-text',
    '.p-novel__body',
    '.p-novel__text',
    '.novel__body',
    '.chapter-content',
    '.entry-content',
    'article',
    'main',
  ];

  for (const selector of selectors) {
    let element = '';
    if (selector.startsWith('#')) element = findElementById(html, selector.slice(1));
    else if (selector.startsWith('.')) element = findElementsByClass(html, selector.slice(1))[0] || '';
    else {
      const match = String(html).match(new RegExp(`<${selector}\\b[^>]*>[\\s\\S]*?<\\/${selector}>`, 'i'));
      element = match?.[0] || '';
    }

    const paragraphs = extractParagraphTexts(element).filter(isLikelyNovelText);
    if (paragraphs.length >= 3) return paragraphs;
  }

  const cleaned = stripNoise(html);
  return extractParagraphTexts(cleaned)
    .filter(isLikelyNovelText)
    .slice(0, MAX_PARAGRAPHS);
}

function extractNovelContent(html, pageUrl) {
  const cleaned = stripNoise(html);
  const paragraphs = [];
  const title = firstTextFromSelectors(cleaned, ['.novel_title', '.p-novel__title', '.novel-header__title', '#novel_title'])
    || extractMetaContent(cleaned, 'og:title').replace(/\s*-\s*.*$/u, '');
  const subtitle = firstTextFromSelectors(cleaned, ['.novel_subtitle', '.p-novel__subtitle', '.chapter_title', '.chapter-title', '#novel_subtitle']);

  uniquePush(paragraphs, title);
  uniquePush(paragraphs, subtitle);
  for (const paragraph of pickNovelBody(cleaned)) uniquePush(paragraphs, paragraph);

  return {
    paragraphs: paragraphs.slice(0, MAX_PARAGRAPHS),
    navigation: extractNavigation(cleaned, pageUrl),
  };
}

function buildSourceMain(paragraphs, offset = 0) {
  return paragraphs
    .map((text, index) => `<p id="p${String(offset + index + 1).padStart(4, '0')}">${escapeHtml(text)}</p>`)
    .join('\n');
}

function buildUserPrompt(sourceSlot) {
  return `<main id="원문">\n${sourceSlot}\n</main>\n<main id="번역">`;
}

function extractTranslatedMain(output) {
  const normalized = String(output || '').trim();
  const match = normalized.match(/<main\s+id=["']번역["'][^>]*>[\s\S]*?<\/main>/i);
  return match ? match[0] : normalized;
}

function extractTranslatedParagraphs(output) {
  const translatedMain = extractTranslatedMain(output);
  return [...String(translatedMain).matchAll(/<p\b[^>]*\bid\s*=\s*(["'])([^"']+)\1[^>]*>[\s\S]*?<\/p>/gi)]
    .map((match) => match[0]);
}

function chunkArray(items, size) {
  const chunks = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getRetryDelayMs(payload, attempt) {
  const retryDelay = payload?.error?.details?.find((detail) => detail['@type']?.includes('RetryInfo'))?.retryDelay;
  const seconds = retryDelay?.match(/^(\d+(?:\.\d+)?)s$/)?.[1];
  if (seconds) return Math.min(Number(seconds) * 1000, 30000);
  return Math.min(1500 * 2 ** attempt, 12000);
}

async function translateWithGemini(sourceSlot, note = '', providedApiKey = '', promptOverride = '', requestedModel = '') {
  const geminiApiKey = String(providedApiKey || '').trim() || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.GOOGLE_AI_API_KEY;
  if (!geminiApiKey) {
    throw new Error('GEMINI_API_KEY 환경 변수가 설정되어 있지 않습니다.');
  }

  const model = String(requestedModel || DEFAULT_GEMINI_MODEL).replace(/^models\//, '').trim() || DEFAULT_GEMINI_MODEL;
  const basePrompt = String(promptOverride || DEFAULT_SYSTEM_PROMPT);
  const systemPrompt = basePrompt.replace('{{note}}', note.trim())
    + '\n\n[분할 표시 규칙]\n현재 앱은 번역 결과를 조각별로 즉시 화면에 표시한다. 출력 <p> 안에는 40줄 공백 블록을 넣지 않는다.';
  const requestBody = {
    systemInstruction: {
      parts: [{ text: systemPrompt }],
    },
    contents: [
      {
        role: 'user',
        parts: [{ text: buildUserPrompt(sourceSlot) }],
      },
    ],
  };

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  let payload;
  let apiResponse;
  const maxRetries = Number(process.env.GEMINI_RETRY_COUNT || 3);

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    apiResponse = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'x-goog-api-key': geminiApiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify(requestBody),
    });

    payload = await apiResponse.json();
    const retryable = apiResponse.status === 429 || apiResponse.status === 503 || /high demand|overloaded|resource has been exhausted/i.test(payload.error?.message || '');
    if (apiResponse.ok || !retryable || attempt === maxRetries) break;
    await sleep(getRetryDelayMs(payload, attempt));
  }

  if (!apiResponse.ok) {
    const message = payload.error?.message || 'Gemini API 요청에 실패했습니다.';
    throw new Error(`${message} (model: ${model})`);
  }

  const text = payload.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || '')
    .join('')
    .trim();

  if (!text) {
    const reason = payload.candidates?.[0]?.finishReason;
    throw new Error(reason ? `Gemini API 응답에 번역 텍스트가 없습니다. (${reason})` : 'Gemini API 응답에 번역 텍스트가 없습니다.');
  }

  return text;
}

async function readRequestBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

async function handleTranslate(request, response) {
  const writeEvent = (payload) => response.write(`${JSON.stringify(payload)}\n`);

  try {
    const body = JSON.parse(await readRequestBody(request) || '{}');
    const targetUrl = new URL(body.url);
    if (!['http:', 'https:'].includes(targetUrl.protocol)) {
      sendJson(response, 400, { error: 'http 또는 https 링크만 사용할 수 있습니다.' });
      return;
    }

    response.writeHead(200, {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    });

    const pageResponse = await fetch(targetUrl, {
      headers: {
        'user-agent': 'Trans/1.0 (+https://example.local)',
        accept: 'text/html,application/xhtml+xml',
      },
    });
    if (!pageResponse.ok) {
      writeEvent({ type: 'error', error: `원문 페이지를 가져오지 못했습니다. (${pageResponse.status})` });
      response.end();
      return;
    }

    const html = await pageResponse.text();
    const { paragraphs, navigation } = extractNovelContent(html, targetUrl.href);
    if (!paragraphs.length) {
      writeEvent({ type: 'error', error: '소설 제목/회차 제목/본문으로 보이는 일본어 문단을 찾지 못했습니다.' });
      response.end();
      return;
    }

    const fallbackNextUrl = incrementLastNumber(targetUrl.href);
    const nextUrl = navigation.nextUrl || fallbackNextUrl;
    writeEvent({
      type: 'meta',
      total: paragraphs.length,
      nextUrl,
      navigation: { ...navigation, nextUrl },
    });

    const chunks = chunkArray(paragraphs, Number(process.env.TRANSLATE_CHUNK_SIZE || 10));
    let completed = 0;
    for (const chunk of chunks) {
      const sourceSlot = buildSourceMain(chunk, completed);
      const translated = await translateWithGemini(sourceSlot, body.note || '', body.apiKey || '', body.prompt || '', body.model || '');
      const paragraphsHtml = extractTranslatedParagraphs(translated);
      completed += chunk.length;
      writeEvent({
        type: 'chunk',
        html: paragraphsHtml.join('\n'),
        completed,
        total: paragraphs.length,
        percent: Math.round((completed / paragraphs.length) * 100),
      });
    }

    writeEvent({ type: 'done', completed, total: paragraphs.length, percent: 100, nextUrl, navigation: { ...navigation, nextUrl } });
    response.end();
  } catch (error) {
    if (!response.headersSent) {
      sendJson(response, 500, { error: error.message || '번역 중 오류가 발생했습니다.' });
      return;
    }
    writeEvent({ type: 'error', error: error.message || '번역 중 오류가 발생했습니다.' });
    response.end();
  }
}

function incrementLastNumber(rawUrl) {
  return String(rawUrl).replace(/(\d+)(?!.*\d)/, (number) => String(Number(number) + 1));
}

async function serveStatic(request, response) {
  const requestUrl = new URL(request.url, `http://${request.headers.host}`);
  const pathname = decodeURIComponent(requestUrl.pathname === '/' ? '/index.html' : requestUrl.pathname);
  const filePath = path.normalize(path.join(PUBLIC_DIR, pathname));

  if (!filePath.startsWith(PUBLIC_DIR)) {
    response.writeHead(403);
    response.end('Forbidden');
    return;
  }

  try {
    const data = await fs.readFile(filePath);
    response.writeHead(200, { 'content-type': MIME_TYPES[path.extname(filePath)] || 'application/octet-stream' });
    response.end(data);
  } catch {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    response.end('Not found');
  }
}

const server = http.createServer(async (request, response) => {
  if (request.method === 'GET' && request.url === '/api/default-prompt') {
    sendJson(response, 200, { prompt: DEFAULT_SYSTEM_PROMPT });
    return;
  }

  if (request.method === 'POST' && request.url === '/api/translate') {
    await handleTranslate(request, response);
    return;
  }

  if (request.method === 'GET') {
    await serveStatic(request, response);
    return;
  }

  response.writeHead(405, { allow: 'GET, POST' });
  response.end('Method Not Allowed');
});

server.listen(PORT, () => {
  console.log(`Gemini novel translator listening on http://localhost:${PORT}`);
});
