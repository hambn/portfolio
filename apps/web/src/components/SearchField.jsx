// SearchField.jsx — the filter field of a list page: icon, `/` hint, clear button.
import React from 'react';
import Icon from './Icon.jsx';
import './search-field.css';

/** `onChange` gets the new text. Escape clears a field that has some. */
export default function SearchField({ value, onChange, onFocus, label, placeholder }) {
  return (
    <div className="search-field">
      <Icon name="search" className="search-field-icon" />
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && value) {
            event.stopPropagation();
            onChange('');
          }
        }}
        onFocus={onFocus}
        placeholder={placeholder}
        aria-label={label}
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="search"
        className="search-field-input"
      />
      {value ? (
        <button
          type="button"
          className="search-field-clear"
          onClick={() => onChange('')}
          aria-label="clear search"
        >
          <Icon name="x" />
        </button>
      ) : (
        <kbd className="search-field-key" aria-hidden="true">
          /
        </kbd>
      )}
    </div>
  );
}
