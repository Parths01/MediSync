import { useCallback, useId, useRef, type ReactNode } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { Locale } from "../../i18n/locale-tools";

// The API already bounds a page to 50 metadata-only records. Avoid an
// additional scroll region and virtualizer overhead for small pages.
export const OWNER_LIST_WINDOW_THRESHOLD = 30;
export function shouldWindowOwnerList(count: number, fullPage: boolean) {
  return count >= OWNER_LIST_WINDOW_THRESHOLD && !fullPage;
}

const labels: Record<
  Locale,
  {
    full: string;
    window: string;
    scroll: string;
    list: string;
    hint: string;
  }
> = {
  en: {
    full: "Show full page",
    window: "Use scrollable list",
    scroll: "Scrollable private records",
    list: "Private records on this page",
    hint: "Scroll this list with the arrow, Page Up, Page Down, Home and End keys when focused. Show full page to read every record on this page without the scroll window.",
  },
  hi: {
    full: "पूरा पेज दिखाएँ",
    window: "स्क्रॉल करने योग्य सूची उपयोग करें",
    scroll: "स्क्रॉल करने योग्य निजी रिकॉर्ड",
    list: "इस पेज के निजी रिकॉर्ड",
    hint: "फ़ोकस होने पर तीर, पेज अप, पेज डाउन, होम और एंड कुंजियों से सूची स्क्रॉल करें। स्क्रॉल विंडो के बिना सभी रिकॉर्ड पढ़ने के लिए पूरा पेज दिखाएँ।",
  },
  mr: {
    full: "संपूर्ण पृष्ठ दाखवा",
    window: "स्क्रोल करता येणारी यादी वापरा",
    scroll: "स्क्रोल करता येणाऱ्या खाजगी नोंदी",
    list: "या पृष्ठावरील खाजगी नोंदी",
    hint: "फोकस असताना बाण, पेज अप, पेज डाउन, होम आणि एंड कळांनी यादी स्क्रोल करा. स्क्रोल विंडोशिवाय सर्व नोंदी वाचण्यासाठी संपूर्ण पृष्ठ दाखवा.",
  },
  gu: {
    full: "આખું પાનું બતાવો",
    window: "સ્ક્રોલ કરી શકાય તેવી સૂચિ વાપરો",
    scroll: "સ્ક્રોલ કરી શકાય તેવા ખાનગી રેકોર્ડ",
    list: "આ પાનાના ખાનગી રેકોર્ડ",
    hint: "ફોકસ હોય ત્યારે તીર, પેજ અપ, પેજ ડાઉન, હોમ અને એન્ડ કીથી સૂચિ સ્ક્રોલ કરો. સ્ક્રોલ વિન્ડો વિના બધા રેકોર્ડ વાંચવા આખું પાનું બતાવો.",
  },
};

type Row = { id: number | string };
type RowsProps<T extends Row> = {
  items: T[];
  renderRow: (item: T) => ReactNode;
};
function WindowedRows<T extends Row>({
  items,
  renderRow,
  language,
  hintId,
}: RowsProps<T> & { language: Locale; hintId: string }) {
  const scroll = useRef<HTMLDivElement>(null);
  const getItemKey = useCallback(
    (index: number) => String(items[index].id),
    [items],
  );
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scroll.current,
    getItemKey,
    estimateSize: () => 96,
    gap: 8,
    overscan: 3,
  });
  const text = labels[language];
  return (
    <div
      className="ole-scroll-window"
      ref={scroll}
      role="region"
      tabIndex={0}
      aria-label={text.scroll}
      aria-describedby={hintId}
      onKeyDown={(event) => {
        if (
          event.target !== event.currentTarget ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey
        )
          return;
        if (event.key !== "Home" && event.key !== "End") return;
        // Native End targets the current estimated scroll extent (and may
        // scroll the outer document). Use TanStack's explicit edge commands
        // so it reconciles the offset as newly mounted rows are measured.
        event.preventDefault();
        event.stopPropagation();
        if (event.key === "End")
          virtualizer.scrollToEnd({ behavior: "instant" });
        else virtualizer.scrollToOffset(0, { behavior: "instant" });
      }}
    >
      <div
        role="list"
        aria-label={text.list}
        className="ole-virtual-results"
        style={{ height: virtualizer.getTotalSize() }}
      >
        {virtualizer.getVirtualItems().map(({ key, index, start }) => (
          <div
            key={key}
            ref={virtualizer.measureElement}
            data-index={index}
            role="listitem"
            aria-posinset={index + 1}
            aria-setsize={items.length}
            className="ole-virtual-row"
            style={{ transform: `translateY(${start}px)` }}
          >
            {renderRow(items[index])}
          </div>
        ))}
      </div>
    </div>
  );
}

export function OwnerListViewport<T extends Row>({
  items,
  renderRow,
  language,
  fullPage,
  onFullPageChange,
}: RowsProps<T> & {
  language: Locale;
  fullPage: boolean;
  onFullPageChange: (fullPage: boolean) => void;
}) {
  const resultsId = useId();
  const hintId = useId();
  const text = labels[language];
  const windowed = shouldWindowOwnerList(items.length, fullPage);
  return (
    <>
      {items.length >= OWNER_LIST_WINDOW_THRESHOLD && (
        <div className="ole-view-controls">
          <button
            type="button"
            className="button outline"
            aria-controls={resultsId}
            onClick={() => onFullPageChange(!fullPage)}
          >
            {windowed ? text.full : text.window}
          </button>
          {windowed && <p id={hintId}>{text.hint}</p>}
        </div>
      )}
      <div id={resultsId} className="ole-page-results">
        {windowed ? (
          <WindowedRows
            items={items}
            renderRow={renderRow}
            language={language}
            hintId={hintId}
          />
        ) : (
          <div
            className="ole-results ole-full-results"
            role="list"
            aria-label={text.list}
          >
            {items.map((item) => (
              <div key={String(item.id)} role="listitem">
                {renderRow(item)}
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
