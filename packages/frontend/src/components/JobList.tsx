import { FixedSizeList } from "react-window";
import { JobSummary } from "../api/client";
import { JobRow } from "./JobRow";

const ROW_HEIGHT = 44;

export function JobList({
  items,
  hasMore,
  onLoadMore,
  onDelete,
}: {
  items: JobSummary[];
  hasMore: boolean;
  onLoadMore: () => void;
  onDelete: (jobId: string) => void;
}) {
  if (items.length === 0) {
    return (
      <p style={{ color: "var(--color-text-secondary)", padding: "var(--space-4)" }}>No jobs here yet.</p>
    );
  }

  const itemCount = hasMore ? items.length + 1 : items.length;

  return (
    <FixedSizeList
      height={520}
      width="100%"
      itemCount={itemCount}
      itemSize={ROW_HEIGHT}
      onItemsRendered={({ visibleStopIndex }) => {
        if (hasMore && visibleStopIndex >= items.length - 5) {
          onLoadMore();
        }
      }}
    >
      {({ index, style }) =>
        index >= items.length ? (
          <div style={{ ...style, padding: "var(--space-3)", color: "var(--color-text-secondary)" }}>
            Loading more...
          </div>
        ) : (
          <JobRow key={items[index].jobId} job={items[index]} style={style} onDelete={onDelete} />
        )
      }
    </FixedSizeList>
  );
}
