import { useState, useRef } from "react";
import { Plus, X } from "lucide-react";
import { categories, tagKey } from "./model";

export default function Tags({
  name = "cat",
  initial,
  options,
}: {
  name?: "cat" | "author";
  initial: string;
  options: string[];
}) {
  const authors = name === "author",
    entry = name + "-entry",
    help = name + "-help";
  const [labels, setLabels] = useState(() => categories(initial));
  const [text, type] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const known = (label: string) =>
    options.find((x) => tagKey(x) === tagKey(label)) || label;
  function add(input: string) {
    setLabels((prev) => categories([...prev, ...categories(input).map(known)]));
    type("");
    field.current?.focus();
  }
  const typed = tagKey(text);
  const suggestions = options
    .filter(
      (x) =>
        tagKey(x).includes(typed) &&
        !labels.some((y) => tagKey(y) === tagKey(x)),
    )
    .slice(0, 8);
  const all = categories([...labels, ...categories(text).map(known)]);
  return (
    <div className="tagField">
      <label htmlFor={entry}>{authors ? "المؤلفون" : "التصنيفات"}</label>
      <input type="hidden" name={name} value={all.join("، ")} />
      {labels.length > 0 && (
        <div className="tagRow">
          {labels.map((label) => (
            <button
              type="button"
              key={label}
              aria-label={"إزالة " + label}
              onClick={() => setLabels(labels.filter((x) => x !== label))}
            >
              {label}
              <X size={16} />
            </button>
          ))}
        </div>
      )}
      <div className="tagEntry">
        <input
          id={entry}
          ref={field}
          autoComplete="off"
          placeholder={authors ? "اكتب اسم المؤلف" : "مثلاً علم النفس"}
          enterKeyHint="done"
          aria-describedby={help}
          value={text}
          onChange={(e) => {
            const parts = e.target.value.split(/[,،]/u);
            const rest = parts.pop() || "";
            if (parts.length) add(parts.join(","));
            type(rest.trimStart());
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (["Enter", ",", "،"].includes(e.key)) {
              e.preventDefault();
              add(text);
            }
          }}
          onPaste={(e) => {
            const content = e.clipboardData.getData("text");
            if (/[,،\r\n]/.test(content)) {
              e.preventDefault();
              const el = e.currentTarget;
              add(
                text.slice(0, el.selectionStart ?? text.length) +
                  content +
                  text.slice(el.selectionEnd ?? text.length),
              );
            }
          }}
        />
        <button
          type="button"
          aria-label={authors ? "إضافة مؤلف" : "إضافة تصنيف"}
          disabled={!typed}
          onClick={() => add(text)}
        >
          <Plus size={20} />
        </button>
      </div>
      <small id={help}>
        {authors
          ? "افصل الأسماء بفاصلة أو اضغط + أو Enter."
          : "اضغط + أو Enter أو افصل التصنيفات بفاصلة."}
      </small>
      {(!authors || typed.length > 0) && suggestions.length > 0 && (
        <div
          className="tagRow suggestions"
          aria-label={authors ? "مؤلفون مقترحون" : "تصنيفات مقترحة"}
        >
          {suggestions.map((label) => (
            <button
              type="button"
              className="light"
              key={label}
              onClick={() => add(label)}
            >
              <Plus size={14} />
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
