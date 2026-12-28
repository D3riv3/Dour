const colors = [
  "#eed9b1",
  "#fbf4e5",
  "#114c4a",
  "#224370",
  "#fd6921",
  "#dfba8c",
  "#252424",
  "#95bca6",
  "#ab4536",
  "#ddd2b7",
  "#513846",
  "#c5a468",
];
export function Cover({ b }: { b: any }) {
  const k = b.art % 12,
    c = colors[k],
    ink = [2, 3, 6, 8, 10].includes(k) ? "#fae0a6" : "#242421";
  if (b.cover)
    return <img className="book" src={"/api?cover=" + b.cover} alt={b.title} />;
  return (
    <div className={"book a" + k} style={{ background: c, color: ink }}>
      <svg
        viewBox="0 0 160 235"
        width="100%"
        height="100%"
        style={{ position: "absolute", inset: 0 }}
      >
        {k === 1 ? (
          Array.from({ length: 520 }, (_, i) => (
            <circle
              key={i}
              cx={80 + Math.sin(i * 2.4) * Math.sqrt(i) * 3.2}
              cy={143 + Math.cos(i * 2.4) * Math.sqrt(i) * 2.6}
              r={(i % 3) * 0.45 + 1}
              fill="#bc8b37"
            />
          ))
        ) : k === 2 || k === 6 ? (
          <g stroke={ink} fill="none">
            <rect x="11" y="9" width="140" height="215" />
            <rect x="15" y="13" width="132" height="207" />
            {Array.from({ length: 18 }, (_, i) => (
              <rect
                key={i}
                x="46"
                y="108"
                width="70"
                height="70"
                transform={"rotate(" + i * 5 + " 81 143)"}
              />
            ))}
          </g>
        ) : k === 3 ? (
          <>
            {Array.from({ length: 40 }, (_, i) => (
              <circle
                key={i}
                cx={(i * 47) % 160}
                cy={(i * 83) % 220}
                r={(i % 2) + 0.6}
                fill="#ffdd8c"
              />
            ))}
            <circle cx="79" cy="213" r="58" fill="#9abcb3" />
            <path
              d="M75 164 l-6 -28 8 -17 9 2 8 36 -10 -6 -1 15 -4 -18Z"
              fill="#e4b558"
            />
            <circle cx="81" cy="114" r="8" fill="#fee59b" />
            <path d="M84 122 Q110 105 134 122 Q108 115 88 128" fill="#ec8356" />
          </>
        ) : k === 4 ? (
          <path
            d="M46 147 Q84 184 119 144"
            fill="none"
            stroke="black"
            strokeWidth="6"
          />
        ) : (
          <>
            <circle cx="98" cy="124" r="36" fill="#cf572d" />
            {["#c98d50", "#90613b", "#30534b", "#1c3532"].map((f, i) => (
              <path
                key={i}
                fill={f}
                d={
                  "M0 " +
                  (128 + i * 21) +
                  "q45 " +
                  (i % 2 ? 44 : -48) +
                  " 90 2t90 -5V240H0Z"
                }
              />
            ))}
            <path
              d="M30 212Q46 157 39 116 Q21 111 12 132 Q12 111 34 111 Q11 93 0 109 Q10 89 39 107 Q29 76 16 80 Q40 76 42 103 Q59 77 76 93 Q55 90 46 107 Q69 97 78 122 Q59 107 44 113 Q56 114 59 139 L43 117 Q52 171 40 212Z"
              fill="#192e2b"
            />
          </>
        )}
      </svg>
      <strong>{b.title}</strong>
      <small style={{ color: k === 1 || k === 4 ? ink : "#fff2ce" }}>
        {b.author}
      </small>
    </div>
  );
}
