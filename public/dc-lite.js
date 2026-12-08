/* dc-lite: tiny renderer for the SMORT.PM pages ({{holes}}, sc-for, sc-if, onClick, setState). */
(function () {
  function lookup(scope, path) {
    path = path.trim();
    if (path === 'true') return true;
    if (path === 'false') return false;
    if (/^-?\d+(\.\d+)?$/.test(path)) return Number(path);
    var parts = path.split('.'), v = scope;
    for (var i = 0; i < parts.length; i++) { if (v == null) return undefined; v = v[parts[i]]; }
    return v;
  }
  var HOLE = /\{\{\s*([^}]+?)\s*\}\}/g;
  var WHOLE = /^\s*\{\{\s*([^}]+?)\s*\}\}\s*$/;
  function interp(str, scope) {
    return str.replace(HOLE, function (_, p) { var v = lookup(scope, p); return v == null ? '' : String(v); });
  }
  function build(node, scope, out) {
    if (node.nodeType === 3) { out.push(document.createTextNode(interp(node.nodeValue, scope))); return; }
    if (node.nodeType !== 1) return;
    var tag = node.localName;
    if (tag === 'sc-for' || node.hasAttribute('sc-each')) {
      var each = tag === 'sc-for';
      var list = lookup(scope, (node.getAttribute(each ? 'list' : 'sc-each') || '').replace(/[{}]/g, '')) || [];
      var as = node.getAttribute(each ? 'as' : 'sc-as') || 'item';
      list.forEach(function (item, i) {
        var s = Object.create(scope); s[as] = item; s.$index = i;
        if (each) { node.childNodes.forEach(function (c) { build(c, s, out); }); }
        else { var el = node.cloneNode(false); el.removeAttribute('sc-each'); el.removeAttribute('sc-as'); fill(node, el, s); out.push(el); }
      });
      return;
    }
    if (tag === 'sc-if') {
      if (lookup(scope, (node.getAttribute('value') || '').replace(/[{}]/g, ''))) node.childNodes.forEach(function (c) { build(c, scope, out); });
      return;
    }
    var el = node.cloneNode(false);
    fill(node, el, scope);
    out.push(el);
  }
  function fill(src, el, scope) {
    Array.prototype.slice.call(src.attributes).forEach(function (a) {
      if (a.name.indexOf('hint-') === 0) { el.removeAttribute(a.name); return; }
      if (a.value.indexOf('{{') < 0) return;
      var m = a.value.match(WHOLE);
      if (a.name.indexOf('on') === 0 && m) {
        el.removeAttribute(a.name);
        var fn = lookup(scope, m[1]);
        if (typeof fn === 'function') el.addEventListener(a.name.slice(2), function (e) { fn(e); });
        return;
      }
      el.setAttribute(a.name, interp(a.value, scope));
    });
    var kids = [];
    (src.content || src).childNodes.forEach(function (c) { build(c, scope, kids); });
    kids.forEach(function (k) { el.appendChild(k); });
  }
  function DCLogic(props) { this.props = props || {}; this.state = {}; }
  DCLogic.prototype.setState = function (p) { Object.assign(this.state, p); this.__render(); };
  DCLogic.prototype.forceUpdate = function () { this.__render(); };
  window.DCLogic = DCLogic;
  window.DC = {
    mount: function (Comp) {
      var tpl = document.getElementById('dc-template');
      var root = document.getElementById('dc-root');
      var c = new Comp({});
      window.DC.instance = c;
      c.__render = function () {
        var vals = c.renderVals ? c.renderVals() : {};
        var out = [];
        tpl.content.childNodes.forEach(function (n) { build(n, vals, out); });
        var y = window.scrollY;
        root.replaceChildren.apply(root, out);
        window.scrollTo(0, y);
        document.dispatchEvent(new CustomEvent('dc:render'));
      };
      c.__render();
      if (c.componentDidMount) c.componentDidMount();
    }
  };
})();
