// 미리 적어 두는 진행 자료(content/*.txt) 읽기.
// 문제 파일 형식: "# 코너 이름" 줄 아래에 한 줄에 한 문제. "문제 | 정답"처럼 정답을 붙이면 진행자 화면에만 보인다 (여러 개면 쉼표로 구분).
// 빈 줄과 "//"로 시작하는 줄은 무시한다. 파일을 고치면 서버를 다시 켜지 않아도 다음에 읽을 때 반영된다.
import { readFileSync } from 'node:fs';

const MAX_TEXT = 120;
const MAX_ANSWER = 500; // 줄줄이 말해요처럼 모범 답안이 많은 문제도 담을 수 있게 넉넉히
const clean = (v, max = MAX_TEXT) => v.trim().replace(/\s+/g, ' ').slice(0, max);

/** → [{ id, corner, text, answer }]. id는 코너와 문제로 만들어 파일 순서가 바뀌어도 같다. */
export function loadQuestions(file) {
  let raw;
  try {
    raw = readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('문제 파일을 읽지 못했습니다:', err.message);
    return [];
  }
  const list = [];
  const seen = new Set();
  let corner = '기타';
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('//')) continue;
    if (t.startsWith('#')) {
      corner = clean(t.replace(/^#+/, '')) || '기타';
      continue;
    }
    const bar = t.indexOf('|');
    const text = clean(bar === -1 ? t : t.slice(0, bar));
    const answer = bar === -1 ? '' : clean(t.slice(bar + 1), MAX_ANSWER);
    const id = `${corner}|${text}`;
    if (!text || seen.has(id)) continue;
    seen.add(id);
    list.push({ id, corner, text, answer });
  }
  return list;
}
