import { useCallback, useEffect, useState } from "react";
import { getComplaint, watchComplaints, type ComplaintDetail } from "./complaints";
import { openRequests, watchRequests, type InfoRequest } from "./requests";

/** One complaint kept fresh while its screen is open: the row, its steps and job, and what it waits for from the user. */
export function useComplaintLive(id: string) {
  const [data, setData] = useState<ComplaintDetail | null>(null);
  const [open, setOpen] = useState<InfoRequest[]>([]);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(() => Promise.all([getComplaint(id), openRequests(id).catch(() => [] as InfoRequest[])])
    .then(([d, r]) => { setData(d); setOpen(r); setLoadError(false); })
    .catch(() => setLoadError(true)), [id]);
  useEffect(() => {
    void load();
    const stopComplaint = watchComplaints(() => { void load(); }, id);
    const stopRequests = watchRequests(() => { void load(); });
    return () => { stopComplaint(); stopRequests(); };
  }, [id, load]);

  return { data, open, loadError, reload: load, clearError: () => setLoadError(false) };
}
