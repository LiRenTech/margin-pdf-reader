import { useEffect, useRef, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { useReader, useReaderCommand } from '../../ReaderContext.jsx';

export default function NoteDialog() {
  const { noteEditor: note, name } = useReader();
  const command = useReaderCommand();
  const dialog = useRef(null),
    input = useRef(null);
  const [text, setText] = useState('');
  useEffect(() => {
    if (note) {
      setText(note.text || '');
      dialog.current.showModal();
      input.current.focus();
    } else dialog.current.close();
  }, [note]);
  const title = note?.id ? (note.type === 'note' ? '编辑批注' : '为标注写下想法') : '写下你的想法';
  return (
    <dialog
      ref={dialog}
      id="noteDialog"
      className="dialog note-dialog"
      aria-labelledby="noteDialogTitle"
      aria-describedby="noteLocation"
      onCancel={() => command('closeNote')}
    >
      <div className="modal-content">
        <header>
          <div className="modal-icon">
            <Icon name="comment" />
          </div>
          <h2 id="noteDialogTitle">{title}</h2>
          <p id="noteLocation">{note ? `第 ${note.page} 页 · ${name}` : ''}</p>
        </header>
        <form
          id="noteForm"
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim()) command('saveNote', text);
            else input.current.focus();
          }}
        >
          <section>
            <blockquote id="noteQuote" hidden={!note?.quote}>
              {note?.quote || ''}
            </blockquote>
            <label className="label" htmlFor="noteText">
              你的批注
            </label>
            <textarea
              ref={input}
              className="textarea"
              id="noteText"
              placeholder="这个地方，让你想到了什么？"
              rows="6"
              maxLength="20000"
              aria-label="批注内容"
              required
              value={text}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                  event.preventDefault();
                  event.currentTarget.form.requestSubmit();
                }
              }}
            />
            <div className="editor-meta">
              <span>⌘ / Ctrl + Enter 保存</span>
              <span id="noteCharCount">{text.length.toLocaleString('en-US')} / 20,000</span>
            </div>
          </section>
          <footer>
            <button
              type="button"
              className="btn"
              data-variant="outline"
              id="cancelNote"
              onClick={() => command('closeNote')}
            >
              取消
            </button>
            <button className="btn" type="submit">
              <Icon name="check" />
              保存批注
            </button>
          </footer>
        </form>
        <button
          type="button"
          className="btn"
          data-variant="ghost"
          data-size="icon-sm"
          id="cancelNoteX"
          aria-label="关闭批注编辑"
          onClick={() => command('closeNote')}
        >
          <Icon name="close" />
        </button>
      </div>
    </dialog>
  );
}
