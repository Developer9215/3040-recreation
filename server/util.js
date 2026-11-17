import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** 정렬된 목록에 순위를 매긴다. 값이 같으면 같은 순위(공동 순위). */
export function assignRanks(list, valueOf) {
  list.forEach((item, i) => {
    item.rank = i > 0 && valueOf(list[i - 1]) === valueOf(item) ? list[i - 1].rank : i + 1;
  });
  return list;
}

/** 저장된 상태 파일 읽기. 없으면 null. */
export function loadData(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('저장된 상태를 읽지 못했습니다:', err.message);
    return null;
  }
}

/** 호출이 몰려도 최대 1초에 한 번만 파일에 저장하는 함수를 만든다. */
export function createSaver(file, getData) {
  let timer = null;
  return () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      try {
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(`${file}.tmp`, JSON.stringify(getData()));
        renameSync(`${file}.tmp`, file); // 쓰는 도중 꺼져도 기존 파일이 깨지지 않게 교체
      } catch (err) {
        console.error('상태 저장에 실패했습니다:', err.message);
      }
    }, 1000);
  };
}
