import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, ImagePlus, Trash2 } from 'lucide-react';
import { imageTypes, MAX_IMAGE_BYTES, type Media } from '@platform/contracts';
import { ApiRequestError } from '@platform/sdk';
import { Notice, Skeleton, Spinner } from '@platform/ui';
import { useSignedIn } from '../app/session';
import { mediaUrl } from '../lib/config';

/**
 * Upload, order and remove photos for a service, or for the business gallery when serviceId
 * is null. The first photo is the cover clients see first.
 */
export const PhotoManager = ({
  serviceId,
  max,
  coverLabel = 'Cover',
}: {
  serviceId: string | null;
  max: number;
  coverLabel?: string;
}) => {
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const key = ['media', serviceId ?? 'gallery'];
  const photos = useQuery({ queryKey: key, queryFn: () => api.media(serviceId) });

  const refresh = async (next: Media[]) => {
    queryClient.setQueryData(key, next);
    await queryClient.invalidateQueries({ queryKey: ['services'] });
  };

  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      let latest: Media[] = photos.data ?? [];
      for (const file of files) latest = await api.uploadMedia(file, serviceId);
      return latest;
    },
    onSuccess: refresh,
    onError: (error) =>
      setProblem(error instanceof ApiRequestError ? error.message : 'Upload failed. Try again.'),
  });
  const order = useMutation({
    mutationFn: (ids: string[]) => api.orderMedia(serviceId, ids),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      await api.deleteMedia(id);
      return (photos.data ?? []).filter((p) => p.id !== id);
    },
    onSuccess: refresh,
  });

  const choose = (list: FileList | null) => {
    setProblem(null);
    const files = [...(list ?? [])];
    const room = max - (photos.data?.length ?? 0);
    const bad = files.find(
      (f) => !(imageTypes as readonly string[]).includes(f.type) || f.size > MAX_IMAGE_BYTES,
    );
    if (bad) return setProblem(`${bad.name}: use a JPG, PNG or WebP photo up to 5 MB.`);
    if (files.length > room)
      return setProblem(`You can add ${room} more photo${room === 1 ? '' : 's'}.`);
    if (files.length) upload.mutate(files);
  };

  const move = (index: number, by: -1 | 1) => {
    const ids = (photos.data ?? []).map((p) => p.id);
    const [moved] = ids.splice(index, 1);
    if (!moved) return;
    ids.splice(index + by, 0, moved);
    order.mutate(ids);
  };

  const list = photos.data ?? [];
  const full = list.length >= max;

  return (
    <div className="flex flex-col gap-3">
      {problem ? <Notice>{problem}</Notice> : null}
      {photos.isPending ? (
        <div className="grid grid-cols-3 gap-2">
          <Skeleton className="aspect-[4/3]" />
          <Skeleton className="aspect-[4/3]" />
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {list.map((photo, index) => (
            <figure
              key={photo.id}
              className="group relative aspect-[4/3] overflow-hidden rounded-xl bg-surface-muted ring-1 ring-line"
            >
              <img
                src={mediaUrl(photo.path)}
                alt={photo.alt ?? ''}
                loading="lazy"
                className="size-full object-cover"
              />
              {index === 0 ? (
                <span className="absolute left-1.5 top-1.5 rounded-md bg-brand px-1.5 py-0.5 text-[11px] font-semibold text-on-brand">
                  {coverLabel}
                </span>
              ) : null}
              <div className="absolute inset-x-0 bottom-0 flex justify-between gap-1 bg-navy/80 p-1 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                <div className="flex gap-1">
                  <IconButton
                    label="Move earlier"
                    disabled={index === 0 || order.isPending}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowLeft className="size-3.5" />
                  </IconButton>
                  <IconButton
                    label="Move later"
                    disabled={index === list.length - 1 || order.isPending}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowRight className="size-3.5" />
                  </IconButton>
                </div>
                <IconButton
                  label="Remove photo"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(photo.id)}
                >
                  <Trash2 className="size-3.5" />
                </IconButton>
              </div>
            </figure>
          ))}
          {!full ? (
            <button
              type="button"
              onClick={() => input.current?.click()}
              disabled={upload.isPending}
              className="flex aspect-[4/3] flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-line text-sm font-medium text-ink-muted transition hover:border-brand hover:bg-brand-soft hover:text-brand-ink disabled:opacity-60"
            >
              {upload.isPending ? <Spinner /> : <ImagePlus className="size-5" />}
              {upload.isPending ? 'Uploading' : 'Add photos'}
            </button>
          ) : null}
        </div>
      )}
      <input
        ref={input}
        type="file"
        accept={imageTypes.join(',')}
        multiple
        hidden
        onChange={(e) => {
          choose(e.target.files);
          e.target.value = '';
        }}
      />
      <p className="text-xs text-ink-faint">
        Up to {max} photos, 5 MB each. The first one is the {coverLabel.toLowerCase()}.
      </p>
    </div>
  );
};

const IconButton = ({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    disabled={disabled}
    onClick={onClick}
    className="grid size-7 place-items-center rounded-lg text-white transition hover:bg-white/20 disabled:opacity-40"
  >
    {children}
  </button>
);
