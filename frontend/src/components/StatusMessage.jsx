export default function StatusMessage({ type = "loading", message, onRetry }) {
  const defaults = {
    loading: "Loading...",
    empty: "Nothing to show yet.",
    error: "Something went wrong.",
  };

  return (
    <div
      className={`status status-${type}`}
      role={type === "error" ? "alert" : "status"}
    >
      {type === "loading" && <span className="spinner" aria-hidden="true" />}
      <p>{message ?? defaults[type]}</p>
      {type === "error" && onRetry && (
        <button type="button" className="proceed-button" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}