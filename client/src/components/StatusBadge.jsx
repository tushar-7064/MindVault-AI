const STATUS_STYLES = {
  uploading: 'badge badge--gray',
  processing: 'badge badge--yellow',
  ready: 'badge badge--green',
  failed: 'badge badge--red',
};

export default function StatusBadge({ status }) {
  return <span className={STATUS_STYLES[status] || 'badge'}>{status}</span>;
}
