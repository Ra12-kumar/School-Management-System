// Shows the newest uploaded photograph. Only people who may see the documents receive it.
import { useEffect, useState } from 'react';
import { api } from '../services/api.js';

export function Photograph({ documents = [], name }) {
  const photo = [...documents].reverse().find((d) => d.kind === 'Photograph' && d.mimeType.startsWith('image/'));
  const [url, setUrl] = useState(null);

  useEffect(() => {
    if (!photo) return undefined;
    let made;
    let gone = false;
    api.blob(`/documents/${photo.id}`)
      .then((blob) => {
        if (gone) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      // The document list still offers the file if the preview cannot be read.
      .catch(() => {});
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
      setUrl(null);
    };
  }, [photo?.id]);

  if (!url) return null;
  return <img src={url} alt={`Photograph of ${name}`} className="border-line rounded-panel mb-3 size-24 border object-cover" />;
}
