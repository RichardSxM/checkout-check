import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { type ReactNode, useId, useState } from 'react';
import { Button } from '../../components/Button.tsx';
import { CheckboxField } from '../../components/CheckboxField.tsx';
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx';
import { DataTable } from '../../components/DataTable.tsx';
import { EmptyState } from '../../components/EmptyState.tsx';
import { Form } from '../../components/Form.tsx';
import { Progress } from '../../components/Progress.tsx';
import { RadioField } from '../../components/RadioField.tsx';
import { SelectField } from '../../components/SelectField.tsx';
import { StatusLabel } from '../../components/StatusLabel.tsx';
import { TextField } from '../../components/TextField.tsx';
import { TextLink } from '../../components/TextLink.tsx';
import { showMessage } from '../../messages.ts';
import { pageHead } from '../../page-title.ts';
import { SCAN_STATUS } from '../../scan-status.ts';

export const Route = createFileRoute('/voorbeelden/')({ head: pageHead('Voorbeelden'), component: Examples });

const wait = () => new Promise((done) => setTimeout(done, 600));

function Examples() {
  return (
    <div className="grid gap-8">
      <div className="grid gap-4">
        <h1>Voorbeelden</h1>
        <p>
          Alle onderdelen van de app, met verzonnen gegevens. Lees in de{' '}
          <TextLink to="/voorbeelden/tweede">tweede pagina</TextLink> hoe je hier terugkomt.
        </p>
      </div>
      <Buttons />
      <Messages />
      <ExampleForm />
      <FailingForm />
      <Part title="Labels en voortgang">
        <ul className="flex flex-wrap gap-2">
          {Object.values(SCAN_STATUS).map(({ word, tone }) => (
            <li key={word}>
              <StatusLabel tone={tone}>{word}</StatusLabel>
            </li>
          ))}
        </ul>
        <Progress label="Scan van Theewinkel" value={40} />
        <Progress label="Scan van Fietsenzaak" />
      </Part>
      <Table />
      <Part title="Leeg overzicht">
        <EmptyState action={<Button>Winkel toevoegen</Button>}>
          Hier komen de winkels die je test. Voeg er een toe om te beginnen.
        </EmptyState>
      </Part>
      <Dialogs />
      <Rows />
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  const heading = useId();
  return (
    <section aria-labelledby={heading} className="grid min-w-0 justify-items-stretch gap-4">
      <h2 id={heading}>{title}</h2>
      {children}
    </section>
  );
}

function Buttons() {
  return (
    <Part title="Knoppen">
      <div className="flex flex-wrap gap-4">
        <Button>Bewaren</Button>
        <Button look="secondary">Sluiten zonder bewaren</Button>
        <Button look="danger">Verwijderen</Button>
        <Button isBusy>Scan starten</Button>
      </div>
    </Part>
  );
}

function Messages() {
  const navigate = useNavigate();
  return (
    <Part title="Meldingen">
      <div className="flex flex-wrap gap-4">
        <Button
          id="toon-gelukt"
          look="secondary"
          onPress={() => showMessage('success', 'De winkel Theewinkel is bewaard.')}
        >
          Toon gelukt
        </Button>
        <Button look="secondary" onPress={() => showMessage('info', 'De scan duurt ongeveer twee minuten.')}>
          Toon informatie
        </Button>
        <Button look="secondary" onPress={() => showMessage('warning', 'De scan is niet helemaal afgerond.')}>
          Toon waarschuwing
        </Button>
        <Button
          look="secondary"
          onPress={() => showMessage('problem', 'De winkel is niet bereikbaar. Controleer het adres.')}
        >
          Toon probleem
        </Button>
        <Button
          look="secondary"
          onPress={() => {
            showMessage('success', 'Je bent nu op de tweede pagina.', { afterMove: true });
            void navigate({ to: '/voorbeelden/tweede' });
          }}
        >
          Ga verder met een melding
        </Button>
      </div>
    </Part>
  );
}

function ExampleForm() {
  return (
    <Part title="Formulier">
      <Form
        onSubmit={async () => {
          await wait();
          return [
            { message: 'Je kunt nu geen winkel toevoegen. Verwijder er eerst een.' },
            { field: 'winkeladres', message: 'Vul een adres in dat begint met https://' },
            // The second mistake of one field doesn't show.
            { field: 'winkeladres', message: 'Dit adres is te kort' },
            { field: 'platform', message: 'Kies een platform' },
            { field: 'toestemming', message: 'Kies wie toestemming gaf' },
            { field: 'akkoord', message: 'Bevestig dat je de winkel mag testen' },
          ];
        }}
      >
        <TextField name="winkelnaam" label="Naam van de winkel" />
        <TextField
          name="winkeladres"
          label="Adres van de winkel"
          help="Bijvoorbeeld https://www.voorbeeld.nl"
          type="url"
        />
        <TextField name="contact" label="E-mailadres" type="email" isOptional />
        <TextField name="wachtwoord" label="Wachtwoord van de testomgeving" type="password" isOptional />
        <TextField name="notitie" label="Notitie" rows={3} isOptional />
        <SelectField
          name="platform"
          label="Platform"
          help="Dit staat vaak onderaan de winkel."
          options={[
            { value: 'woo', label: 'WooCommerce' },
            { value: 'magento', label: 'Magento' },
            { value: 'anders', label: 'Een ander platform' },
          ]}
        />
        <RadioField
          name="toestemming"
          label="Wie gaf toestemming?"
          help="Zonder toestemming vullen we geen formulieren in."
          options={[
            { value: 'eigen', label: 'Het is onze eigen winkel' },
            { value: 'klant', label: 'De klant, op papier' },
            { value: 'geen', label: 'Nog niemand' },
          ]}
        />
        <CheckboxField name="akkoord" label="Ik mag deze winkel testen" />
        <CheckboxField
          name="bericht"
          label="Stuur een bericht als de scan klaar is"
          help="Naar het adres van je account."
          isOptional
          defaultSelected
        />
        <Button id="versturen" type="submit">
          Winkel bewaren
        </Button>
      </Form>
    </Part>
  );
}

/** Fails the first time and works after that. */
function FailingForm() {
  const [tried, setTried] = useState(false);
  return (
    <Part title="Formulier dat eerst mislukt">
      <Form
        onSubmit={async () => {
          await wait();
          setTried(true);
          if (!tried) throw new Error('Expected: this form fails the first time');
          showMessage('success', 'Het rapport is bewaard.');
          return [];
        }}
      >
        <TextField name="rapportnaam" label="Naam van het rapport" />
        <Button type="submit">Rapport bewaren</Button>
      </Form>
    </Part>
  );
}

const SHOPS = [
  { name: 'Theewinkel', address: 'https://thee.example', scanned: '12 december 2026', status: SCAN_STATUS.finished },
  { name: 'Fietsenzaak', address: 'https://fiets.example', scanned: '9 december 2026', status: SCAN_STATUS.partial },
  { name: 'Boekhandel', address: 'https://boek.example', scanned: '3 december 2026', status: SCAN_STATUS.failed },
];

function Table() {
  return (
    <Part title="Tabel">
      <DataTable
        caption="Winkels en hun laatste scan"
        rows={SHOPS}
        rowKey={(shop) => shop.name}
        columns={[
          { head: 'Winkel', cell: (shop) => shop.name },
          { head: 'Adres', cell: (shop) => shop.address },
          { head: 'Laatste scan', cell: (shop) => <span className="whitespace-nowrap">{shop.scanned}</span> },
          { head: 'Status', cell: (shop) => <StatusLabel tone={shop.status.tone}>{shop.status.word}</StatusLabel> },
        ]}
      />
    </Part>
  );
}

function Dialogs() {
  const [open, setOpen] = useState<'remove' | 'stop' | 'fail' | null>(null);
  const [removed, setRemoved] = useState(false);
  const close = () => setOpen(null);
  return (
    <Part title="Vensters">
      <div className="flex flex-wrap gap-4">
        {!removed && (
          <Button id="open-verwijderen" look="danger" onPress={() => setOpen('remove')}>
            Winkel verwijderen
          </Button>
        )}
        <Button look="secondary" onPress={() => setOpen('stop')}>
          Scan stoppen
        </Button>
        <Button look="secondary" onPress={() => setOpen('fail')}>
          Venster dat mislukt
        </Button>
      </div>
      <ConfirmDialog
        isOpen={open === 'remove'}
        onClose={close}
        title="Theewinkel verwijderen?"
        action="Winkel verwijderen"
        destructive
        onConfirm={async () => {
          await wait();
          setRemoved(true);
          return undefined;
        }}
      >
        <p>De winkel en alle scans gaan weg. Dit kun je niet ongedaan maken.</p>
      </ConfirmDialog>
      <ConfirmDialog
        isOpen={open === 'stop'}
        onClose={close}
        title="De scan stoppen?"
        action="Scan stoppen"
        onConfirm={async () => {
          await wait();
          return undefined;
        }}
      >
        <p>Je kunt later een nieuwe scan starten.</p>
      </ConfirmDialog>
      <ConfirmDialog
        isOpen={open === 'fail'}
        onClose={close}
        title="Rapport verwijderen?"
        action="Rapport verwijderen"
        destructive
        onConfirm={async () => {
          await wait();
          return 'Het rapport is niet verwijderd. Probeer het over een minuut opnieuw.';
        }}
      >
        <p>Dit lukt in dit voorbeeld nooit, zodat je ziet wat er dan gebeurt.</p>
      </ConfirmDialog>
    </Part>
  );
}

/** Each row has its own dialog, which leaves the page together with its row. */
function Rows() {
  const [reports, setReports] = useState(['november', 'oktober']);
  return (
    <Part title="Lijst met een venster per rij">
      {reports.length > 0 && (
        <ul className="grid gap-4">
          {reports.map((month) => (
            <Row key={month} month={month} onRemove={() => setReports((all) => all.filter((one) => one !== month))} />
          ))}
        </ul>
      )}
    </Part>
  );
}

function Row({ month, onRemove }: { month: string; onRemove: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="flex flex-wrap items-center gap-4">
      Rapport van {month}
      <Button look="secondary" onPress={() => setOpen(true)}>
        Rapport van {month} verwijderen
      </Button>
      <ConfirmDialog
        isOpen={open}
        onClose={() => setOpen(false)}
        title={`Rapport van ${month} verwijderen?`}
        action="Rapport verwijderen"
        destructive
        onConfirm={async () => {
          await wait();
          onRemove();
          return undefined;
        }}
      >
        <p>Dit kun je niet ongedaan maken.</p>
      </ConfirmDialog>
    </li>
  );
}
