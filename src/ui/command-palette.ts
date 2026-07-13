import { NAVIGATION_ITEMS, groupForDestination } from '../app/navigation.js';
import type { ThemeId } from '../domain/settings.js';
import { Dialog, type DialogController } from './primitives.js';

interface PaletteCommand {
  id: string;
  label: string;
  description: string;
  group: string;
  keywords: string[];
  run(): void | Promise<void>;
}

export interface CommandPaletteController {
  open(): void;
  close(): void;
  recordRecent(destination: string): void;
  destroy(): void;
}

export function createCommandPalette(options: {
  navigate(destination: string): Promise<void>;
  openSettings(): void;
  setTheme(theme: ThemeId): void;
}): CommandPaletteController {
  const recent: string[] = [];
  let dialog: DialogController | null = null;
  let activeIndex = 0;

  const commands = (): PaletteCommand[] => {
    const recentSet = new Set(recent);
    const navigation = NAVIGATION_ITEMS.map((item) => ({
      id: `navigate-${item.id}`,
      label: item.label,
      description: item.description,
      group: recentSet.has(item.id) ? 'Recent destinations' : groupForDestination(item.id)?.label ?? 'Navigate',
      keywords: item.keywords,
      run: () => options.navigate(item.id),
    }));
    return [
      ...navigation.sort((left, right) => {
        const leftRecent = recent.indexOf(left.id.replace('navigate-', ''));
        const rightRecent = recent.indexOf(right.id.replace('navigate-', ''));
        if (leftRecent >= 0 || rightRecent >= 0) return (leftRecent < 0 ? 99 : leftRecent) - (rightRecent < 0 ? 99 : rightRecent);
        return left.label.localeCompare(right.label);
      }),
      { id: 'settings', label: 'Open Settings', description: 'Appearance, sources, archive, and accessibility.', group: 'Actions', keywords: ['preferences', 'configuration'], run: options.openSettings },
      ...([
        ['cosmic-dark', 'Use dark theme'],
        ['cosmic-light', 'Use light theme'],
        ['high-contrast', 'Use high contrast theme'],
      ] as Array<[ThemeId, string]>).map(([theme, label]) => ({
        id: `theme-${theme}`,
        label,
        description: 'Change appearance.',
        group: 'Actions',
        keywords: ['appearance', 'theme', theme],
        run: () => options.setTheme(theme),
      })),
    ];
  };

  const close = () => dialog?.close();

  const open = () => {
    if (dialog?.element.isConnected) return;
    // A second aria-modal dialog would make both focus traps and the declared
    // accessibility tree incorrect. Commands that launch a dialog close this
    // palette before running, while Ctrl+K inside another dialog is ignored.
    if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
    const root = document.createElement('div');
    root.className = 'command-palette';
    const helpId = 'command-palette-help';
    const listId = 'command-palette-results';
    const input = document.createElement('input');
    input.className = 'input command-palette-input';
    input.type = 'search';
    input.placeholder = 'Type a destination or action';
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-controls', listId);
    input.setAttribute('aria-describedby', helpId);
    const help = document.createElement('p');
    help.id = helpId;
    help.className = 'command-palette-help';
    help.textContent = 'Use ↑ and ↓ to move, Enter to choose, and Escape to close.';
    const status = document.createElement('div');
    status.className = 'sr-only';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    const list = document.createElement('div');
    list.className = 'command-palette-results';
    list.id = listId;
    list.setAttribute('role', 'listbox');
    root.append(input, help, status, list);

    let filtered: PaletteCommand[] = [];
    const updateActive = () => {
      list.querySelectorAll<HTMLElement>('[role="option"]').forEach((option, index) => {
        option.classList.toggle('is-active', index === activeIndex);
        option.setAttribute('aria-selected', String(index === activeIndex));
      });
      const active = filtered[activeIndex];
      if (active) input.setAttribute('aria-activedescendant', `command-option-${active.id}`);
      else input.removeAttribute('aria-activedescendant');
    };
    const render = () => {
      const query = input.value.trim().toLocaleLowerCase('en-US');
      filtered = commands().filter((command) => (
        !query || `${command.label} ${command.description} ${command.group} ${command.keywords.join(' ')}`
          .toLocaleLowerCase('en-US')
          .includes(query)
      ));
      activeIndex = Math.max(0, Math.min(activeIndex, filtered.length - 1));
      list.replaceChildren();
      let previousGroup = '';
      filtered.forEach((command, index) => {
        if (command.group !== previousGroup) {
          const group = document.createElement('div');
          group.className = 'command-palette-group';
          group.textContent = command.group;
          group.setAttribute('role', 'presentation');
          list.append(group);
          previousGroup = command.group;
        }
        const option = document.createElement('div');
        option.className = `command-palette-option${index === activeIndex ? ' is-active' : ''}`;
        option.id = `command-option-${command.id}`;
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', String(index === activeIndex));
        const label = document.createElement('span');
        label.className = 'command-palette-label';
        label.textContent = command.label;
        const description = document.createElement('span');
        description.className = 'command-palette-description';
        description.textContent = command.description;
        option.append(label, description);
        option.addEventListener('pointermove', () => {
          if (activeIndex === index) return;
          activeIndex = index;
          updateActive();
        });
        option.addEventListener('mousedown', (event) => event.preventDefault());
        option.addEventListener('click', () => void invoke(command));
        list.append(option);
      });
      updateActive();
      status.textContent = `${filtered.length} command${filtered.length === 1 ? '' : 's'} available.`;
    };

    const invoke = async (command: PaletteCommand | undefined) => {
      if (!command) return;
      close();
      await command.run();
    };

    input.addEventListener('input', () => { activeIndex = 0; render(); });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown') activeIndex = Math.min(filtered.length - 1, activeIndex + 1);
      else if (event.key === 'ArrowUp') activeIndex = Math.max(0, activeIndex - 1);
      else if (event.key === 'Home') activeIndex = 0;
      else if (event.key === 'End') activeIndex = Math.max(0, filtered.length - 1);
      else if (event.key === 'Enter') {
        event.preventDefault();
        void invoke(filtered[activeIndex]);
        return;
      } else return;
      event.preventDefault();
      updateActive();
      document.getElementById(input.getAttribute('aria-activedescendant') ?? '')?.scrollIntoView({ block: 'nearest' });
    });

    dialog = Dialog({
      title: 'Go to or run a command',
      className: 'command-palette-overlay',
      content: [root],
      initialFocus: input,
      onClose: () => { dialog = null; },
    });
    render();
    dialog.open();
  };

  const onGlobalKeydown = (event: KeyboardEvent) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase('en-US') === 'k') {
      event.preventDefault();
      open();
    }
  };
  document.addEventListener('keydown', onGlobalKeydown);

  return {
    open,
    close,
    recordRecent(destination) {
      const index = recent.indexOf(destination);
      if (index >= 0) recent.splice(index, 1);
      recent.unshift(destination);
      recent.splice(6);
    },
    destroy() {
      close();
      document.removeEventListener('keydown', onGlobalKeydown);
    },
  };
}
