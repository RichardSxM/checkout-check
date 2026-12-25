/** Dutch title and fix for each axe rule we run. axe's own Dutch file is almost empty. */
export const RULES_NL: Record<string, [title: string, fix: string]> = {
  'area-alt': [
    'Klikbaar gebied in afbeelding heeft geen naam',
    'Geef elk <area>-element een alt-tekst die het doel van de link beschrijft.',
  ],
  'aria-allowed-attr': [
    'ARIA-attribuut past niet bij de rol',
    'Verwijder het attribuut of gebruik een rol die het ondersteunt.',
  ],
  'aria-braille-equivalent': [
    'Brailletekst heeft geen gewone tegenhanger',
    'Geef het onderdeel ook een gewone toegankelijke naam of rolomschrijving.',
  ],
  'aria-command-name': [
    'Knop, link of menu-item heeft geen naam',
    'Voeg zichtbare tekst of een aria-label toe die de functie beschrijft.',
  ],
  'aria-conditional-attr': [
    'ARIA-attribuut is hier niet toegestaan',
    'Gebruik de eigen HTML-status, zoals checked, in plaats van het ARIA-attribuut.',
  ],
  'aria-deprecated-role': ['Verouderde ARIA-rol', 'Vervang de rol door een actuele rol of een gewoon HTML-element.'],
  'aria-hidden-body': [
    'De hele pagina is verborgen voor schermlezers',
    'Verwijder aria-hidden="true" van het <body>-element.',
  ],
  'aria-hidden-focus': [
    'Verborgen onderdeel kan toch focus krijgen',
    'Haal het onderdeel uit de tabvolgorde of verwijder aria-hidden.',
  ],
  'aria-input-field-name': [
    'Invoerveld heeft geen naam',
    'Koppel een zichtbaar label met aria-labelledby, of voeg een aria-label toe.',
  ],
  'aria-meter-name': ['Meter heeft geen naam', 'Voeg een aria-label toe dat beschrijft wat er wordt gemeten.'],
  'aria-progressbar-name': [
    'Voortgangsbalk heeft geen naam',
    'Voeg een aria-label toe dat beschrijft waarvan de voortgang wordt getoond.',
  ],
  'aria-prohibited-attr': [
    'ARIA-attribuut is verboden op dit element',
    'Verwijder het attribuut of geef het element een passende rol.',
  ],
  'aria-required-attr': [
    'Verplicht ARIA-attribuut ontbreekt',
    'Voeg het attribuut toe dat bij de rol hoort, of gebruik het gewone HTML-element.',
  ],
  'aria-required-children': [
    'Rol mist de verplichte onderdelen',
    'Geef de onderliggende elementen de rollen die de bovenliggende rol vereist.',
  ],
  'aria-required-parent': [
    'Rol staat buiten de verplichte groep',
    'Plaats het element in een element met de vereiste bovenliggende rol.',
  ],
  'aria-roledescription': [
    'Rolomschrijving staat op een element zonder rol',
    'Geef het element een passende rol of verwijder aria-roledescription.',
  ],
  'aria-roles': ['Ongeldige ARIA-rol', 'Gebruik een bestaande rol of een gewoon HTML-element.'],
  'aria-tab-name': ['Tabblad heeft geen naam', 'Voeg zichtbare tekst toe aan het tabblad.'],
  'aria-toggle-field-name': [
    'Schakelaar of keuze-optie heeft geen naam',
    'Voeg een label toe dat beschrijft wat er wordt gekozen.',
  ],
  'aria-tooltip-name': ['Tooltip heeft geen tekst', 'Zet leesbare tekst in de tooltip.'],
  'aria-valid-attr-value': [
    'ARIA-attribuut heeft een ongeldige waarde',
    'Corrigeer de waarde en controleer of verwezen id’s op de pagina bestaan.',
  ],
  'aria-valid-attr': ['Onbekend ARIA-attribuut', 'Corrigeer de spelling of verwijder het attribuut.'],
  'audio-caption': ['Audio heeft geen tekstalternatief', 'Bied een uitgeschreven versie van de audio aan.'],
  'autocomplete-valid': [
    'Automatisch invullen is niet goed ingesteld',
    'Gebruik een geldige autocomplete-waarde, zoals email, given-name of postal-code.',
  ],
  'avoid-inline-spacing': [
    'Tekstafstand kan niet worden aangepast',
    'Verwijder !important bij letter-, woord- en regelafstand in style-attributen.',
  ],
  blink: ['Knipperende tekst', 'Verwijder het <blink>-element.'],
  'button-name': [
    'Knop heeft geen naam',
    'Voeg zichtbare tekst of een aria-label toe, zoals "Winkelwagen" of "Sluiten".',
  ],
  bypass: [
    'Herhaalde blokken kunnen niet worden overgeslagen',
    'Voeg een skiplink, een <main>-element of duidelijke koppen toe.',
  ],
  'color-contrast': [
    'Tekst heeft te weinig kleurcontrast',
    'Zorg voor een contrast van minimaal 4,5:1, of 3:1 voor grote tekst.',
  ],
  'css-orientation-lock': ['Scherm zit vast in één stand', 'Laat de pagina zowel staand als liggend werken.'],
  'definition-list': [
    'Definitielijst is onjuist opgebouwd',
    'Gebruik in een <dl> alleen geordende groepen van <dt> en <dd>.',
  ],
  dlitem: ['Definitie staat buiten een definitielijst', 'Plaats <dt> en <dd> in een <dl>-element.'],
  'document-title': ['Pagina heeft geen titel', 'Voeg een <title> toe die de pagina en de webwinkel noemt.'],
  'duplicate-id-aria': [
    'Dezelfde id wordt meerdere keren gebruikt',
    'Maak elke id uniek, zodat labels naar het juiste onderdeel verwijzen.',
  ],
  'form-field-multiple-labels': [
    'Invoerveld heeft meerdere labels',
    'Gebruik één label en koppel extra uitleg met aria-describedby.',
  ],
  'frame-focusable-content': [
    'Onderdelen in een frame zijn niet bereikbaar met het toetsenbord',
    'Verwijder tabindex="-1" van het <iframe>.',
  ],
  'frame-title-unique': ['Meerdere frames hebben dezelfde titel', 'Geef elk <iframe> een eigen beschrijvende titel.'],
  'frame-title': ['Frame heeft geen titel', 'Voeg een title toe aan het <iframe>, zoals "Betaalgegevens".'],
  'html-has-lang': [
    'Taal van de pagina ontbreekt',
    'Voeg een lang-attribuut toe aan het <html>-element, zoals lang="nl".',
  ],
  'html-lang-valid': ['Taal van de pagina is ongeldig', 'Gebruik een geldige taalcode, zoals nl of en.'],
  'html-xml-lang-mismatch': ['Taalinstellingen spreken elkaar tegen', 'Geef lang en xml:lang dezelfde taal.'],
  'image-alt': [
    'Afbeelding heeft geen tekstalternatief',
    'Beschrijf de afbeelding in een alt-tekst, of gebruik alt="" als deze alleen decoratief is.',
  ],
  'input-button-name': ['Formulierknop heeft geen naam', 'Geef de knop een value die de actie beschrijft.'],
  'input-image-alt': ['Afbeeldingsknop heeft geen naam', 'Voeg een alt-tekst toe die de actie beschrijft.'],
  'label-content-name-mismatch': [
    'Zichtbare tekst ontbreekt in de toegankelijke naam',
    'Neem de zichtbare tekst letterlijk op in het aria-label, of verwijder het aria-label. Anders werkt spraakbesturing niet.',
  ],
  label: ['Invoerveld heeft geen label', 'Koppel een zichtbaar <label> aan het veld met for en id.'],
  'link-in-text-block': ['Link valt alleen op door kleur', 'Onderstreep links in lopende tekst.'],
  'link-name': ['Link heeft geen naam', 'Voeg tekst toe die beschrijft waar de link naartoe gaat.'],
  list: ['Lijst is onjuist opgebouwd', 'Plaats in een <ul> of <ol> alleen <li>-elementen.'],
  listitem: ['Lijstonderdeel staat buiten een lijst', 'Plaats het <li>-element in een <ul> of <ol>.'],
  marquee: ['Bewegende tekst kan niet worden gestopt', 'Vervang het <marquee>-element door stilstaande tekst.'],
  'meta-refresh': [
    'Pagina ververst automatisch',
    'Verwijder de automatische verversing of laat de bezoeker die zelf starten.',
  ],
  'meta-viewport': ['Inzoomen is geblokkeerd', 'Verwijder user-scalable=no en een te lage maximum-scale.'],
  'nested-interactive': ['Bedieningselementen staan in elkaar', 'Haal knoppen, links en velden uit elkaar.'],
  'no-autoplay-audio': ['Geluid start automatisch', 'Start geluid pas na een actie, of bied een duidelijke stopknop.'],
  'object-alt': ['Ingesloten object heeft geen tekstalternatief', 'Voeg een aria-label of title toe aan het <object>.'],
  'p-as-heading': ['Tekst ziet eruit als een kop, maar is dat niet', 'Gebruik een echt kopelement, zoals <h2>.'],
  'role-img-alt': [
    'Onderdeel met afbeeldingsrol heeft geen naam',
    'Voeg een aria-label toe dat de afbeelding beschrijft.',
  ],
  'scrollable-region-focusable': [
    'Schuifbaar gebied werkt niet met het toetsenbord',
    'Voeg tabindex="0" en een toegankelijke naam toe aan het gebied.',
  ],
  'select-name': ['Keuzelijst heeft geen label', 'Koppel een zichtbaar <label> aan het <select>-element.'],
  'server-side-image-map': [
    'Afbeelding met klikgebieden vereist een muis',
    'Vervang de klikgebieden door gewone links.',
  ],
  'summary-name': ['Uitklapknop heeft geen naam', 'Voeg tekst toe aan het <summary>-element.'],
  'svg-img-alt': [
    'SVG-afbeelding heeft geen tekstalternatief',
    'Voeg een <title> of aria-label toe, of verberg een decoratieve SVG met aria-hidden="true".',
  ],
  'table-fake-caption': ['Tabeltitel staat in een gewone cel', 'Gebruik een <caption>-element voor de titel.'],
  'target-size': [
    'Klikgebied is te klein',
    'Maak het klikgebied minimaal 24 bij 24 pixels, of zorg voor genoeg ruimte eromheen.',
  ],
  'td-has-header': ['Tabelcel heeft geen kop', 'Voeg <th>-elementen toe aan de tabel.'],
  'td-headers-attr': [
    'Tabelcel verwijst naar een onjuiste kop',
    'Laat het headers-attribuut verwijzen naar koppen in dezelfde tabel.',
  ],
  'th-has-data-cells': [
    'Tabelkop hoort bij geen enkele cel',
    'Koppel de kop aan gegevenscellen of maak er een gewone cel van.',
  ],
  'valid-lang': ['Taalcode is ongeldig', 'Gebruik een geldige taalcode, zoals nl of en.'],
  'video-caption': ['Video heeft geen ondertiteling', 'Voeg ondertiteling toe met een <track kind="captions">.'],
};
