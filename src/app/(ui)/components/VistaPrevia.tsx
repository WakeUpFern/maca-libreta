import type { ComponentProps } from "react";
import Markdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";

const esquema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []).filter((nombre) => nombre !== "img"), "u"],
  attributes: { ...defaultSchema.attributes, u: [] },
};

const REMARK = [remarkGfm];
const REHYPE: NonNullable<ComponentProps<typeof Markdown>["rehypePlugins"]> = [rehypeRaw, [rehypeSanitize, esquema]];

export function VistaPrevia({ texto }: { texto: string }) {
  return (
    <div className="previa" data-testid="vista-previa">
      {texto.trim() === "" ? (
        <p>La nota está vacía. Escribe en el editor para verla aquí.</p>
      ) : (
        <Markdown remarkPlugins={REMARK} rehypePlugins={REHYPE}>
          {texto}
        </Markdown>
      )}
    </div>
  );
}
