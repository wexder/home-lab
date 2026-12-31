import Button from '@material-ui/core/Button';
import Checkbox from '@material-ui/core/Checkbox';
import Dialog from '@material-ui/core/Dialog';
import DialogActions from '@material-ui/core/DialogActions';
import DialogContent from '@material-ui/core/DialogContent';
import DialogContentText from '@material-ui/core/DialogContentText';
import DialogTitle from '@material-ui/core/DialogTitle';
import FormControlLabel from '@material-ui/core/FormControlLabel';
import MenuItem from '@material-ui/core/MenuItem';
import TextField from '@material-ui/core/TextField';
import Typography from '@material-ui/core/Typography';
import { FormEvent, ReactNode, useState } from 'react';
import { fullName } from './dns';
import { DnsRecord, RecordInput } from './types';

/** Runs one request and keeps the dialog open when it fails. */
function useSubmit(action: () => Promise<void>, onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await action();
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };
  return { busy, error, submit };
}

const FormDialog = ({
  title,
  action,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  action: string;
  onSubmit: () => Promise<void>;
  onClose: () => void;
  children: ReactNode;
}) => {
  const { busy, error, submit } = useSubmit(onSubmit, onClose);
  return (
    <Dialog
      open
      onClose={busy ? undefined : onClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby="dns-dialog-title"
    >
      <form onSubmit={submit} noValidate>
        <DialogTitle id="dns-dialog-title">{title}</DialogTitle>
        <DialogContent>
          {children}
          {error && (
            <Typography color="error" role="alert">
              {error}
            </Typography>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="submit"
            color="primary"
            variant="contained"
            disabled={busy}
          >
            {action}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
};

/** Adds a name, or changes the given one. */
export const RecordDialog = ({
  record,
  zones,
  onSave,
  onClose,
}: {
  record?: DnsRecord;
  zones: string[];
  onSave: (input: RecordInput, id?: string) => Promise<void>;
  onClose: () => void;
}) => {
  const [input, setInput] = useState<RecordInput>({
    zone: record?.zone ?? zones[0],
    name: record?.name ?? '',
    type: record?.type ?? 'A',
    value: record?.value ?? '',
    description: record?.description ?? '',
    check: record?.check ?? false,
  });
  const set = (change: Partial<RecordInput>) =>
    setInput(before => ({ ...before, ...change }));

  return (
    <FormDialog
      title={record ? `Edit ${fullName(record)}` : 'Add a name'}
      action="Save"
      onSubmit={() => onSave(input, record?.id)}
      onClose={onClose}
    >
      {record?.warning && (
        <DialogContentText color="error">
          Careful: {record.warning}
        </DialogContentText>
      )}
      <TextField
        id="dns-name"
        label="Name"
        value={input.name}
        onChange={e => set({ name: e.target.value })}
        helperText={
          input.name.trim()
            ? fullName({ zone: input.zone, name: input.name.trim() })
            : 'Without the zone, for example "printer"'
        }
        fullWidth
        margin="dense"
      />
      <TextField
        id="dns-zone"
        label="Zone"
        select
        value={input.zone}
        onChange={e => set({ zone: e.target.value })}
        disabled={!!record}
        fullWidth
        margin="dense"
      >
        {zones.map(zone => (
          <MenuItem key={zone} value={zone}>
            {zone}
          </MenuItem>
        ))}
      </TextField>
      <TextField
        id="dns-type"
        label="Leads to"
        select
        value={input.type}
        onChange={e => set({ type: e.target.value as RecordInput['type'] })}
        fullWidth
        margin="dense"
      >
        <MenuItem value="A">An IPv4 address (A)</MenuItem>
        <MenuItem value="CNAME">Another name (CNAME)</MenuItem>
      </TextField>
      <TextField
        id="dns-value"
        label={input.type === 'A' ? 'IPv4 address' : 'Full host name'}
        value={input.value}
        onChange={e => set({ value: e.target.value })}
        fullWidth
        margin="dense"
      />
      <TextField
        id="dns-description"
        label="What it is"
        value={input.description}
        onChange={e => set({ description: e.target.value })}
        fullWidth
        margin="dense"
      />
      <FormControlLabel
        control={
          <Checkbox
            color="primary"
            checked={input.check}
            onChange={e => set({ check: e.target.checked })}
          />
        }
        label="It is a website: check it, and show problems on the home page"
      />
    </FormDialog>
  );
};

export const DeleteDialog = ({
  record,
  onDelete,
  onClose,
}: {
  record: DnsRecord;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
}) => (
  <FormDialog
    title={`Delete ${fullName(record)}?`}
    action="Delete"
    onSubmit={() => onDelete(record.id)}
    onClose={onClose}
  >
    <DialogContentText>
      The name stops working. It leads to {record.value} now.
    </DialogContentText>
    {record.warning && (
      <DialogContentText color="error">
        Careful: {record.warning}
      </DialogContentText>
    )}
  </FormDialog>
);
