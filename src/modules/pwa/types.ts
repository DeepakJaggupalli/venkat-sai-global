/** Client label props of the offline copies components (plain strings: functions cannot cross to the client). */

export type SaveOfflineLabels = {
  save: string;
  update: string;
  remove: string;
  /** "Saved on {date}." */
  savedOn: string;
  mayChange: string;
  /** "Saving {done} of {total} pages..." */
  saving: string;
  /** "Saved {count} pages on this phone." */
  done: string;
  /** "Saved {count} of {total} pages..." */
  partial: string;
  failed: string;
  removed: string;
  unsupported: string;
  howTo: string;
};

export type OfflineBannerLabels = {
  /** "You are offline. This copy was saved on {date}." */
  offline: string;
  mayChange: string;
};

export type OfflineListLabels = {
  loading: string;
  /** "Saved on {date}" */
  savedOn: string;
  none: string;
  unsupported: string;
};

/** One page of the offline list (`path` with its `?lang=` when the page takes one). */
export type OfflineLink = { id: string; path: string; title: string };
