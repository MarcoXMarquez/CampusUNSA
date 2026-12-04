import React, { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { createSecretarialTicket, fetchTicketRouting, type SecretarialTicketDetail } from "@/lib/api-client";
import { secretarialTicketMessages as messages } from "@/lib/messages/secretarial-ticket-messages";
import { generateClientUuid } from "@/lib/uuid";
import { input, label, TicketIssue, TicketSkeleton } from "./ticket-controls";

function buildTicketSubject(topic: string, description: string): string {
  const firstLine = description.trim().replace(/\s+/g, " ");
  if (!firstLine) return topic;
  const combined = `${topic}: ${firstLine}`;
  return combined.length <= 255 ? combined : `${combined.slice(0, 252).trimEnd()}...`;
}

export function NewSecretarialTicket({
  token,
  userId,
  isOnline,
  initialDescription = "",
  onCreated,
  onReconnect,
}: {
  token: string;
  userId: string;
  isOnline: boolean;
  initialDescription?: string;
  onCreated: (ticket: SecretarialTicketDetail) => void;
  onReconnect: () => void;
}): React.JSX.Element {
  const [requestId] = useState(() => generateClientUuid());
  const [topic, setTopic] = useState("");
  const [description, setDescription] = useState(initialDescription);
  const [faculty, setFaculty] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    setDescription(initialDescription);
  }, [initialDescription]);

  const routing = useQuery({
    queryKey: ["secretarial", userId, "routing"],
    queryFn: ({ signal }) => fetchTicketRouting(token, signal),
    enabled: isOnline,
    retry: false,
  });

  const create = useMutation({
    mutationFn: () =>
      createSecretarialTicket(token, {
        request_id: requestId,
        subject: buildTicketSubject(topic, description),
        description: description.trim(),
        faculty: routing.data?.faculty || faculty,
        confirmed,
        category: topic,
      }),
    onSuccess: onCreated,
  });

  const destination = routing.data?.faculty || faculty;
  const canSubmit =
    isOnline &&
    !routing.error &&
    Boolean(destination) &&
    Boolean(topic) &&
    confirmed &&
    description.trim().length >= 4 &&
    !create.isPending;
  const alternatives = routing.data?.alternatives ?? [];

  return (
    <form
      className="min-w-0 space-y-4 rounded-2xl border border-subtle bg-surface-card p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSubmit) create.mutate();
      }}
    >
      <label className={label}>
        <span>{messages.topic}</span>
        <select
          className={input}
          required
          value={topic}
          onChange={(event) => setTopic(event.target.value)}
        >
          <option value="">{messages.chooseTopic}</option>
          {messages.topics.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </label>

      <label className={label}>
        <span>{messages.queryLabel}</span>
        <textarea
          className={`${input} text-ios-callout resize-none`}
          rows={4}
          required
          minLength={4}
          maxLength={4000}
          placeholder={messages.queryPlaceholder}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </label>

      {routing.isLoading && <TicketSkeleton />}
      {routing.error && (
        <TicketIssue
          error={routing.error}
          onRetry={isOnline ? () => void routing.refetch() : undefined}
          onReconnect={onReconnect}
        />
      )}

      {routing.data?.faculty ? (
        <p className="break-words text-ios-footnote text-ink-secondary">
          {messages.faculty} · {routing.data.faculty}
        </p>
      ) : alternatives.length > 0 ? (
        <label className={label}>
          <span>{messages.faculty}</span>
          <select
            className={input}
            value={faculty}
            required
            onChange={(event) => setFaculty(event.target.value)}
          >
            <option value="">{messages.chooseFaculty}</option>
            {alternatives.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        routing.data && (
          <p role="status" className="text-ios-footnote text-ink-secondary">
            {messages.noFaculty}
          </p>
        )
      )}

      <label className="flex min-h-11 items-center gap-3 text-ios-footnote text-ink-secondary">
        <input
          className="h-5 w-5 shrink-0 accent-brand-cta"
          type="checkbox"
          checked={confirmed}
          onChange={(event) => setConfirmed(event.target.checked)}
        />
        <span>{messages.confirmation}</span>
      </label>

      {create.error && <TicketIssue error={create.error} onReconnect={onReconnect} />}

      <button
        type="submit"
        disabled={!canSubmit}
        className="interactive-cta inline-flex min-h-11 w-full items-center justify-center rounded-full bg-brand-cta px-4 py-2 text-ios-subhead font-semibold text-white disabled:opacity-45"
      >
        {messages.sendQuery}
      </button>
    </form>
  );
}
