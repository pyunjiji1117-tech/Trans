const form = document.querySelector('#translate-form');
const apiKeyInput = document.querySelector('#api-key-input');
const urlInput = document.querySelector('#url-input');
const translateButton = document.querySelector('#translate-button');
const nextButton = document.querySelector('#next-button');
const statusText = document.querySelector('#status');
const result = document.querySelector('#translation-result');
let nextEpisodeUrl = '';

function setStatus(message) {
  statusText.textContent = message;
}

function setLoading(isLoading) {
  translateButton.disabled = isLoading;
  nextButton.disabled = isLoading || !nextEpisodeUrl;
}

function incrementLastNumber(rawUrl) {
  return rawUrl.replace(/(\d+)(?!.*\d)/, (number) => String(Number(number) + 1));
}

async function translateCurrentUrl() {
  const apiKey = apiKeyInput.value.trim();
  const url = urlInput.value.trim();
  if (!apiKey || !url) return;

  setLoading(true);
  setStatus('번역 중입니다.');

  try {
    const response = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ apiKey, url }),
    });
    const payload = await response.json();

    if (!response.ok) {
      throw new Error(payload.error || '번역에 실패했습니다.');
    }

    renderTranslationHtml(payload.html);
    nextEpisodeUrl = payload.nextUrl || incrementLastNumber(url);
    nextButton.disabled = false;
    setStatus(`${payload.sourceCount}개 문단 번역 완료`);
  } catch (error) {
    result.innerHTML = `<p class="empty-state">${escapeHtml(error.message)}</p>`;
    nextEpisodeUrl = '';
    setStatus('오류가 발생했습니다.');
  } finally {
    setLoading(false);
  }
}


function renderTranslationHtml(html) {
  const documentFragment = new DOMParser().parseFromString(String(html), 'text/html');
  const translatedMain = documentFragment.querySelector('main[id="번역"]');

  if (!translatedMain) {
    result.innerHTML = `<p class="empty-state">${escapeHtml(html)}</p>`;
    return;
  }

  const safeMain = document.createElement('main');
  safeMain.id = '번역';

  translatedMain.querySelectorAll('p').forEach((paragraph) => {
    const safeParagraph = document.createElement('p');
    safeParagraph.id = paragraph.id;
    paragraph.childNodes.forEach((node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        safeParagraph.append(document.createTextNode(node.textContent));
      } else if (node.nodeType === Node.ELEMENT_NODE && node.tagName === 'BR') {
        safeParagraph.append(document.createElement('br'));
      }
    });
    safeMain.append(safeParagraph);
  });

  result.replaceChildren(safeMain);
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
  nextButton.disabled = true;
});
