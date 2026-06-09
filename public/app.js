const form = document.querySelector('#translate-form');
const apiKeyInput = document.querySelector('#api-key-input');
const modelInput = document.querySelector('#model-input');
const urlInput = document.querySelector('#url-input');
const promptInput = document.querySelector('#prompt-input');
const translateButton = document.querySelector('#translate-button');
const nextButton = document.querySelector('#next-button');
const statusText = document.querySelector('#status');
const progressBar = document.querySelector('#progress-bar');
const progressText = document.querySelector('#progress-text');
const result = document.querySelector('#translation-result');
const resultNav = document.querySelector('#result-navigation');
let nextEpisodeUrl = '';
let previousEpisodeUrl = '';
let indexUrl = '';

function setStatus(message) {
  statusText.textContent = message;
}

function setProgress(percent) {
  const safePercent = Math.max(0, Math.min(100, Number(percent) || 0));
  progressBar.value = safePercent;
  progressText.textContent = `${safePercent}%`;
}

function setLoading(isLoading) {
  translateButton.disabled = isLoading;
  nextButton.disabled = isLoading || !nextEpisodeUrl;
}

function incrementLastNumber(rawUrl) {
  return rawUrl.replace(/(\d+)(?!.*\d)/, (number) => String(Number(number) + 1));
}

async function loadDefaultPrompt() {
  try {
    const response = await fetch('/api/default-prompt');
    const payload = await response.json();
    promptInput.value = payload.prompt || '';
  } catch {
    promptInput.placeholder = '기본 프롬프트를 불러오지 못했습니다. 비워두면 서버 기본값을 사용합니다.';
  }
}

function resetResult() {
  const safeMain = document.createElement('main');
  safeMain.id = '번역';
  result.replaceChildren(safeMain);
  resultNav.replaceChildren();
  resultNav.hidden = true;
}

async function translateCurrentUrl() {
  const apiKey = apiKeyInput.value.trim();
  const model = modelInput.value;
  const url = urlInput.value.trim();
  const prompt = promptInput.value.trim();
  if (!apiKey || !url) return;

  resetResult();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  setLoading(true);
  setProgress(0);
  setStatus('번역 준비 중입니다.');

  try {
    const response = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ apiKey, model, url, prompt }),
    });

    if (!response.ok || !response.body) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.error || '번역에 실패했습니다.');
    }

    await readTranslationStream(response.body, url);
  } catch (error) {
    result.innerHTML = `<p class="empty-state">${escapeHtml(error.message)}</p>`;
    nextEpisodeUrl = '';
    setStatus('오류가 발생했습니다.');
  } finally {
    setLoading(false);
  }
}

async function readTranslationStream(body, currentUrl) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) handleStreamEvent(line, currentUrl);
  }

  if (buffer.trim()) handleStreamEvent(buffer, currentUrl);
}

function handleStreamEvent(line, currentUrl) {
  if (!line.trim()) return;
  const event = JSON.parse(line);

  if (event.type === 'meta') {
    nextEpisodeUrl = event.nextUrl || incrementLastNumber(currentUrl);
    previousEpisodeUrl = event.navigation?.prevUrl || '';
    indexUrl = event.navigation?.indexUrl || '';
    setStatus(`0/${event.total} 문단 번역 중`);
    renderNavigation();
    return;
  }

  if (event.type === 'chunk') {
    appendTranslationHtml(event.html);
    setProgress(event.percent);
    setStatus(`${event.completed}/${event.total} 문단 번역 중`);
    return;
  }

  if (event.type === 'done') {
    nextEpisodeUrl = event.nextUrl || nextEpisodeUrl;
    previousEpisodeUrl = event.navigation?.prevUrl || previousEpisodeUrl;
    indexUrl = event.navigation?.indexUrl || indexUrl;
    setProgress(100);
    setStatus(`${event.total}개 문단 번역 완료`);
    renderNavigation();
    return;
  }

  if (event.type === 'error') {
    throw new Error(event.error || '번역 중 오류가 발생했습니다.');
  }
}

function appendTranslationHtml(html) {
  const safeMain = result.querySelector('main[id="번역"]') || document.createElement('main');
  safeMain.id = '번역';

  const documentFragment = new DOMParser().parseFromString(`<main id="번역">${html}</main>`, 'text/html');
  documentFragment.querySelectorAll('p').forEach((paragraph) => {
    safeMain.append(sanitizeParagraph(paragraph));
  });

  if (!safeMain.parentNode) result.replaceChildren(safeMain);
}

function sanitizeParagraph(paragraph) {
  const safeParagraph = document.createElement('p');
  safeParagraph.id = paragraph.id;
  paragraph.childNodes.forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      safeParagraph.append(document.createTextNode(node.textContent));
    } else if (node.nodeType === Node.ELEMENT_NODE && node.tagName === 'BR') {
      safeParagraph.append(document.createElement('br'));
    }
  });
  return safeParagraph;
}

function renderNavigation() {
  resultNav.replaceChildren();
  const items = [
    { label: '‹ 이전화', url: previousEpisodeUrl },
    { label: '목차', url: indexUrl },
    { label: '다음화 ›', url: nextEpisodeUrl },
  ];

  items.forEach((item) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = item.label;
    button.disabled = !item.url;
    button.addEventListener('click', () => {
      if (!item.url) return;
      urlInput.value = item.url;
      if (item.label.includes('다음화')) nextEpisodeUrl = '';
      translateCurrentUrl();
    });
    resultNav.append(button);
  });

  resultNav.hidden = !items.some((item) => item.url);
  nextButton.disabled = !nextEpisodeUrl;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  translateCurrentUrl();
});

nextButton.addEventListener('click', () => {
  urlInput.value = nextEpisodeUrl || incrementLastNumber(urlInput.value.trim());
  nextEpisodeUrl = '';
  translateCurrentUrl();
});

urlInput.addEventListener('input', () => {
  nextEpisodeUrl = '';
  previousEpisodeUrl = '';
  indexUrl = '';
  nextButton.disabled = true;
  resultNav.hidden = true;
});

loadDefaultPrompt();
