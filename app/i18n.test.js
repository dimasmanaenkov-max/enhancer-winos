const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function element(name, attributes = {}, children = []) {
  const attrs = { ...attributes };
  const node = {
    nodeType: 1,
    nodeName: name.toUpperCase(),
    childNodes: children,
    parentElement: null,
    querySelectorAll() {
      return descendants(this).filter(child => child.nodeType === 1);
    },
    hasAttribute(key) { return Object.hasOwn(attrs, key); },
    getAttribute(key) { return attrs[key] ?? null; },
    setAttribute(key, value) { attrs[key] = value; },
    closest() { return null; }
  };
  children.forEach(child => { child.parentElement = node; });
  return node;
}

function descendants(root) {
  return (root.childNodes || []).flatMap(child => [child, ...descendants(child)]);
}

function text(value) {
  return { nodeType: 3, nodeValue: value, parentElement: null };
}

function renderer(initialLanguage = 'pt') {
  const title = element('button', { title: 'Configurações' });
  const label = text('Aparência');
  title.childNodes.push(label);
  label.parentElement = title;
  const placeholder = element('input', { placeholder: 'Pesquisar' });
  const languageSelect = element('select');
  languageSelect.value = initialLanguage;
  languageSelect.id = 'idioma';
  const root = element('html', {}, [title, placeholder, languageSelect]);
  const document = {
    childNodes: [root],
    documentElement: root,
    querySelector(selector) { return selector === '#idioma' ? languageSelect : null; },
    querySelectorAll(selector) { return selector === '*' ? descendants(root).filter(child => child.nodeType === 1) : []; },
    createTreeWalker(start) {
      const nodes = [start, ...descendants(start)].filter(node => node.nodeType === 3);
      let index = 0;
      return { nextNode() { if (index >= nodes.length) return false; this.currentNode = nodes[index++]; return true; } };
    },
    addEventListener() {}
  };
  let configListener;
  const saved = [];
  const window = {
    enh: {
      async config() { return { idioma: initialLanguage }; },
      aoConfig(callback) { configListener = callback; },
      async salvarApp(value) { saved.push(value); }
    }
  };
  const context = {
    document,
    window,
    NodeFilter: { SHOW_TEXT: 4 },
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    MutationObserver: class { observe() {} },
    console,
    alert() {}
  };
  context.globalThis = context;
  const source = fs.readFileSync(path.join(__dirname, 'i18n.js'), 'utf8');
  vm.runInNewContext(source, context);
  return { document, languageSelect, label, title, placeholder, saved, get configListener() { return configListener; }, window };
}

test('loads and persists the selected language across app windows', async () => {
  const app = renderer();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(app.document.documentElement.lang, 'pt-BR');
  assert.equal(app.label.nodeValue, 'Aparência');

  await app.window.enhI18n.definir('en');
  assert.equal(app.saved.length, 1);
  assert.equal(app.saved[0].idioma, 'en');
  assert.equal(app.document.documentElement.lang, 'en-US');
  assert.equal(app.label.nodeValue, 'Appearance');
  assert.equal(app.title.getAttribute('title'), 'Settings');
  assert.equal(app.placeholder.getAttribute('placeholder'), 'Search');
  assert.equal(app.languageSelect.value, 'en');

  app.configListener({ idioma: 'ru' });
  assert.equal(app.document.documentElement.lang, 'ru-RU');
  assert.equal(app.label.nodeValue, 'Внешний вид');
  assert.equal(app.title.getAttribute('title'), 'Параметры');
  assert.equal(app.languageSelect.value, 'ru');
});
