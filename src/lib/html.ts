import { parse, type DefaultTreeAdapterMap } from "parse5";
type Node = DefaultTreeAdapterMap["node"];
export type HtmlElement = DefaultTreeAdapterMap["element"];
const childNodes = (node: Node): Node[] => "childNodes" in node ? node.childNodes : [];

export const parseHtml = (html: string) => parse(html);
export const attr = (node: HtmlElement, name: string) => node.attrs.find((a) => a.name === name)?.value;
export const hasClass = (node: HtmlElement, name: string) => (attr(node, "class") ?? "").split(/\s+/).includes(name);

/** Iterative tree traversal avoids recursive stack growth on external markup. */
export function elements(root: Node, predicate: (el: HtmlElement) => boolean): HtmlElement[] {
  const found: HtmlElement[] = [];
  const stack = [...childNodes(root)].reverse();
  while (stack.length) {
    const node = stack.pop()!;
    if ("tagName" in node && predicate(node)) found.push(node);
    const children = childNodes(node);
    for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]!);
  }
  return found;
}
export function first(root: Node, predicate: (el: HtmlElement) => boolean): HtmlElement | undefined {
  const stack = [...childNodes(root)].reverse();
  while (stack.length) {
    const node = stack.pop()!;
    if ("tagName" in node && predicate(node)) return node;
    const children = childNodes(node);
    for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]!);
  }
  return undefined;
}
export function textContent(root: Node | undefined): string {
  if (!root) return "";
  const parts: string[] = [];
  const stack = [root];
  while (stack.length) {
    const node = stack.pop()!;
    if ("value" in node && node.nodeName === "#text") parts.push(node.value);
    const children = childNodes(node);
    for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]!);
  }
  return parts.join("");
}
