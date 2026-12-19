import { parseDocument } from 'yaml';

// Разделитель занимает отдельную строку. В ссылках внутри шапки тоже встречается «---».
export function splitPost(src) {
  const m = src.match(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/);
  return m ? { fm: m[1], body: m[2] } : { fm: '', body: src };
}

// Классификатор и хеш ревью должны видеть одни и те же поля целиком.
export function readArticleFields(frontmatter) {
  const doc = parseDocument(frontmatter);
  if (doc.errors.length) throw doc.errors[0];
  const data = doc.toJS();
  const lead = data?.lead;
  if (lead !== undefined && typeof lead !== 'string') throw new TypeError('Article lead must be a YAML string');
  function scalar(key) {
    const node = doc.get(key, true);
    if (!node?.range) return '';
    const [start, end] = node.range;
    const raw = frontmatter.slice(start, end);
    // Сохраняем кавычки однострочных значений для уже выданных хешей.
    return /[\r\n]/.test(raw) || raw.startsWith('*') ? JSON.stringify(data[key]) : raw.trim();
  }
  return { title: scalar('title'), description: scalar('description'), lead };
}

export function readArticleLead(frontmatter) {
  return readArticleFields(frontmatter).lead;
}
