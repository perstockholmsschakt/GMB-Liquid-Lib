

declare let BatchRequest: BatchRequestI;

/** Gränssnitt för BatchRequest-biblioteket som hanterar batch-anrop mot Google APIs. */
interface BatchRequestI {
  /** Kör ett batch-anrop. */
  Do: (options: unknown) => unknown;
  /** Kör ett batch-anrop med felhantering. */
  EDo: (options: unknown) => unknown;
}

/**
 * Ersätter liquid-variabler ({{variabelnamn}}) i filnamn och filinnehåll
 * för en lista med Google Drive-filer och -mappar.
 *
 * Filnamn uppdateras via ett batch-anrop till Drive API.
 * Filinnehåll uppdateras direkt via Docs respektive Sheets API.
 *
 * @param filesWithVariablesInName Filer vars filnamn innehåller liquid-variabler.
 * @param filesWithVariablesInside Filer vars innehåll innehåller liquid-variabler.
 * @param foldersWithVariablesInName Mappar vars namn innehåller liquid-variabler.
 * @param variables Nyckel-värde-par där nyckeln är liquid-variabeln (t.ex. `{{förnamn}}`)
 *   och värdet är ersättningssträngen.
 * @returns `'Success'` när operationen är klar.
 */
export function replaceLiquids(
  filesWithVariablesInName: FileWithLiquid[],
  filesWithVariablesInside: FileWithLiquid[],
  foldersWithVariablesInName: FileWithLiquid[],
  variables: Variables
) {
  const result = 'Success';

  console.log(filesWithVariablesInName);
  console.log(variables);

  const fileNameRequests = [
    ...filesWithVariablesInName,
    ...foldersWithVariablesInName,
  ].reduce<
    {
      method: string;
      endpoint: string;
      requestBody: unknown;
    }[]
  >((requests, file) => {
    let fileName = file.fileName;
    if (typeof fileName === 'undefined') return requests;
    let hasChanged = false;
    file.liquids.forEach(liquid => {
      if (liquid in variables) {
        fileName = (fileName as string).replace(liquid, variables[liquid]);
        hasChanged = true;
      }
    });
    if (hasChanged) {
      return [
        ...requests,
        {
          method: 'PATCH',
          endpoint: `https://www.googleapis.com/drive/v3/files/${file.id}?fields=name&supportsAllDrives=true`,
          requestBody: { name: fileName },
        },
      ];
    }
    return requests;
  }, []);

  console.log(fileNameRequests);

  BatchRequest.Do({
    batchPath: 'batch/drive/v3',
    requests: fileNameRequests,
  });

  filesWithVariablesInside.forEach((file: FileWithLiquid) => {
    Logger.log(`Byter variabler i fil: ${file.id}`);
    if (file.mimeType != undefined) {

      switch (file.mimeType) {
        case MimeType.GOOGLE_DOCS:
          try {
            replaceLiquidInDoc(file, variables);
          } catch (error) {
            Logger.log(`Gick inte att byta ut variabler i doc: ${file.id}`);
            Logger.log(error);
          }
          break;
        case MimeType.GOOGLE_SHEETS:
          try {
            replaceLiquidInSheet(file, variables);
          } catch (error) {
            Logger.log(`Gick inte att byta ut variabler i sheet: ${file.id}`);
            Logger.log(error);
          }
          break;
        case MimeType.GOOGLE_SLIDES:
          try {
            replaceLiquidInSlide(file, variables);
          } catch (error) {
            Logger.log(`Gick inte att byta ut variabler i slide: ${file.id}`);
            Logger.log(error);
          }
          break;
      }
    }
  });

  return result;
}

/**
 * Nyckel-värde-par som mappar liquid-variabler till deras ersättningssträngar.
 *
 * @example
 * const variables: Variables = {
 *   '{{förnamn}}': 'Anna',
 *   '{{efternamn}}': 'Svensson',
 *   '{{datum}}': '2026-02-16',
 * };
 */
type Variables = { [key: string]: string };

/**
 * Ersätter liquid-variabler i ett Google Docs-dokument via Docs API:s `batchUpdate`.
 *
 * @param file Filen vars innehåll ska uppdateras.
 * @param variables Nyckel-värde-par med liquid-variabler och ersättningssträngar.
 */
export function replaceLiquidInDoc(file: FileWithLiquid, variables: Variables) {
  Logger.log(`Byter ut variabler i Doc: ${file.id}`);
  Logger.log(file.liquids);
  Logger.log(variables);
  const requests = file.liquids
    .filter(liquid => variables[liquid])
    .map<GoogleAppsScript.Docs.Schema.Request>(liquid => ({
      replaceAllText: {
        replaceText: variables[liquid],
        containsText: {
          text: liquid,
          matchCase: false,
        },
      },
    }));
  Logger.log(requests);
  const res = Docs.Documents?.batchUpdate(
    {
      requests,
    },
    file.id
  );
  Logger.log(res);
}

/**
 * Ersätter liquid-variabler i ett Google Sheets-kalkylblad via Sheets API:s `batchUpdate`.
 * Söker och ersätter i alla blad, skiftlägesokänsligt.
 *
 * @param file Filen vars innehåll ska uppdateras.
 * @param variables Nyckel-värde-par med liquid-variabler och ersättningssträngar.
 */
export function replaceLiquidInSheet(file: FileWithLiquid, variables: Variables) {
  Logger.log(`Byter ut variabler i Sheet: ${file.id}`);
  Logger.log(file.liquids);
  Logger.log(variables);
  const res = Sheets.Spreadsheets?.batchUpdate(
    {
      requests: file.liquids
        .filter(liquid => variables[liquid])
        .map<GoogleAppsScript.Sheets.Schema.Request>(liquid => ({
          findReplace: {
            find: liquid,
            replacement: variables[liquid],
            allSheets: true,
            matchCase: false,
            matchEntireCell: false,
            searchByRegex: false,
            includeFormulas: false,
          },
        })),
    },
    file.id
  );
  Logger.log(res);
}

/** Regex för att matcha liquid-variabler på formen `{{...}}`. */
const regex = /\{\{.+?\}\}/g;

/**
 * En Google Drive-fil eller -mapp som innehåller liquid-variabler,
 * antingen i namn eller i innehåll.
 *
 * Används som indata till {@link replaceLiquids} och returneras av
 * {@link getAllVariableNamesFromFolder}.
 *
 * @example
 * // En Google Docs-fil med liquid-variabler i innehållet
 * const file: FileWithLiquid = {
 *   id: '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgVE2upms',
 *   liquids: ['{{förnamn}}', '{{efternamn}}'],
 *   mimeType: MimeType.GOOGLE_DOCS,
 *   fileName: 'Kontrakt för {{förnamn}} {{efternamn}}',
 * };
 */
export type FileWithLiquid = {
  /**
   * Google Drive fil-ID.
   * Finns i URL:en när filen är öppnad: `https://docs.google.com/...d/<ID>/edit`
   */
  id: string;
  /**
   * Lista med unika liquid-variabler funna i filen eller filnamnet,
   * t.ex. `['{{förnamn}}', '{{efternamn}}']`.
   *
   * Varje liquid har formatet `{{variabelnamn}}` och matchas mot
   * nycklarna i `Variables`-objektet vid ersättning.
   */
  liquids: string[];
  /**
   * MIME-typ för filen enligt Google Drive.
   *
   * Vanliga värden: `MimeType.GOOGLE_DOCS`, `MimeType.GOOGLE_SHEETS`, `MimeType.FOLDER`.
   * Är `undefined` för filer i `filesWithVariablesInName` som inte har
   * sitt innehåll inläst.
   */
  mimeType?: string;
  /**
   * Filens nuvarande namn i Google Drive.
   * Används för att beräkna det nya namnet efter liquid-ersättning.
   * Är `undefined` om filnamnet inte är relevant för operationen.
   */
  fileName?: string;
};

/**
 * Hämtar rekursivt alla filer och mappar under de angivna mapparna
 * som innehåller `{{` i namn eller innehåll.
 *
 * Söker enbart i Google Docs, Google Sheets och mappar.
 * Traverserar undermappar rekursivt.
 *
 * @param folderIds Lista med Google Drive mapp-ID:n att söka i.
 * @param driveId Internt: ID för den delade enhet mappstrukturen ligger i,
 *   `null` om den ligger i "Min enhet". Slås upp automatiskt vid första
 *   anropet (då parametern är `undefined`) och förs sedan vidare genom
 *   rekursionen så att uppslaget bara görs en gång.
 * @returns Platt lista med alla matchande filer och mappar.
 */
export function getAllFilesWithLiquidFromFolder (
  folderIds: string[],
  driveId?: string | null
): GoogleAppsScript.Drive.Schema.File[]  {
  if (driveId === undefined) {
    const rootFolder = Drive.Files?.get(folderIds[0], {
      fields: 'driveId',
      supportsAllDrives: true,
    }) as { driveId?: string };
    driveId = rootFolder?.driveId ?? null;
  }

  const contentMimeTypes = [
    'application/vnd.google-apps.document',
    'application/vnd.google-apps.spreadsheet',
    'application/vnd.google-apps.presentation',
  ];
  // Mappar måste matchas oavsett innehåll/namn så att traverseringen
  // inte av misstag stannar vid en mapp som saknar '{{' i namn/innehåll.
  // Dokument/sheets/slides ska fortfarande bara matchas om de innehåller '{{'.
  const query =
    `(` +
    folderIds.map(id => `'${id}' in parents`).join(' or ') +
    `) and trashed = false and (` +
    `mimeType = '${MimeType.FOLDER}' or (` +
    `(name contains '{{' or fullText contains '{{') and (` +
    contentMimeTypes.map(type => `mimeType = '${type}'`).join(' or ') +
    `))` +
    ')';
  Logger.log(query);

  // Med känt driveId kan sökningen begränsas till just den enheten
  // ('drive') istället för att söka brett över alla enheter ('allDrives').
  const corporaArgs = driveId
    ? { corpora: 'drive', driveId, includeItemsFromAllDrives: true, supportsAllDrives: true }
    : { corpora: 'user' };

  let files: GoogleAppsScript.Drive.Schema.File[] = [];
  let pageToken: string | undefined = undefined;

  do {
    const response = Drive.Files?.list({
      q: query,
      ...corporaArgs,
      pageSize: 1000,
      pageToken,
    }) as {
      files: GoogleAppsScript.Drive.Schema.File[];
      nextPageToken?: string;
    };

    files = [...files, ...(response.files ?? [])];
    pageToken = response.nextPageToken;
  } while (pageToken);

  files.sort((a, b) =>
    (a as { name: string }).name.localeCompare((b as { name: string }).name)
  );

  let result = [...files];

  const childFolderIds = files
    .filter(file => file.mimeType === MimeType.FOLDER)
    .map(folder => folder.id) as string[];

  if (childFolderIds.length > 0) {
    result = [
      ...result,
      ...getAllFilesWithLiquidFromFolder(childFolderIds, driveId),
    ];
  }

  return result;
};

/**
 * Söker igenom en Google Drive-mapp (rekursivt) och returnerar alla filer
 * och mappar som innehåller liquid-variabler, grupperade efter typ.
 *
 * @param folderId Google Drive-ID för rotmappen att söka i.
 * @returns Objekt med tre listor:
 *   - `filesWithVariablesInName` — filer vars filnamn innehåller liquid-variabler.
 *   - `filesWithVariablesInside` — filer vars innehåll innehåller liquid-variabler.
 *   - `foldersWithVariablesInName` — mappar vars namn innehåller liquid-variabler.
 */
export function getAllVariableNamesFromFolder(folderId: string): {
  filesWithVariablesInName: FileWithLiquid[];
  filesWithVariablesInside: FileWithLiquid[];
  foldersWithVariablesInName: FileWithLiquid[];
} {
  const filesWithVariablesInside: FileWithLiquid[] = [];
  const filesWithVariablesInName: FileWithLiquid[] = [];
  const foldersWithVariablesInName: FileWithLiquid[] = [];

  const timerName = `Query all files`;
  console.time(timerName);

  const files = getAllFilesWithLiquidFromFolder([folderId]);

  console.timeEnd(timerName);

  files.forEach(file => {
    const mimeType = file.mimeType;
    const fileId = file.id as string;
    const fileName = (file as { name: string }).name as string;
    const liquidsInFileName = [];
    const liquidsInFile = [];
    liquidsInFileName.push(
      ...getLiquidsFromString((file as { name: string }).name as string)
    );
    switch (mimeType) {
      case MimeType.GOOGLE_DOCS:
        Logger.log(`filen ${fileId} är ett google dokument`);
        liquidsInFile.push(...getLiquidsFromDoc(fileId));
        break;
      case MimeType.GOOGLE_SHEETS:
        Logger.log(`filen ${fileId} är ett google sheets`);
        liquidsInFile.push(...getLiquidsFromSheet(fileId));
        break;
      case MimeType.GOOGLE_SLIDES:
        Logger.log(`filen ${fileId} är en google slides`);
        liquidsInFile.push(...getLiquidsFromSlide(fileId));
        break;
      case MimeType.FOLDER:
        {
          const liquids = getLiquidsFromString(
            (file as { name: string }).name as string
          );
          if (liquids.length) {
            foldersWithVariablesInName.push({ id: fileId, liquids });
          }
        }
        break;
    }
    if (liquidsInFile.length) {
      filesWithVariablesInside.push({
        id: fileId as string,
        mimeType: mimeType,
        liquids: liquidsInFile,
        fileName,
      });
    }
    if (liquidsInFileName.length) {
      filesWithVariablesInName.push({
        id: fileId as string,
        liquids: liquidsInFileName,
        fileName,
      });
    }
  });

  return {
    filesWithVariablesInName,
    filesWithVariablesInside,
    foldersWithVariablesInName,
  };
}

/**
 * Läser ut alla unika liquid-variabler från ett Google Docs-dokument,
 * inklusive sidhuvuden och sidfötter.
 *
 * @param fileId Google Drive fil-ID för dokumentet.
 * @returns Lista med unika liquid-variabler funna i dokumentet.
 */
export function getLiquidsFromDoc(fileId: string) {
  const timerName = `getLiquidsFromDoc ${fileId}`;
  console.time(timerName);
  const doc = DocumentApp.openById(fileId);
  let text = doc.getBody().getText();
  const headersAndFooters = getAllHeadersAndFooters(doc);
  headersAndFooters.forEach(el => (text += ' ' + el.getText()));

  const result = getLiquidsFromString(text);
  console.timeEnd(timerName);
  return result;
}

/**
 * Hämtar alla sidhuvud- och sidfotssektioner från ett Google Docs-dokument.
 *
 * @param doc Google Docs-dokumentet att hämta sektioner från.
 * @returns Lista med sidhuvud- och sidfotselement.
 */
function getAllHeadersAndFooters(doc: GoogleAppsScript.Document.Document) {
  const parent = doc.getBody().getParent();
  const elements = [];
  Logger.log(parent.getNumChildren());

  for (let i = 0; i < parent.getNumChildren(); i++) {
    const child = parent.getChild(i);
    const type = child.getType();
    if (type === DocumentApp.ElementType.FOOTER_SECTION) {
      elements.push(child.asFooterSection());
    } else if (type === DocumentApp.ElementType.HEADER_SECTION) {
      elements.push(child.asHeaderSection());
    }
  }
  return elements;
}

/**
 * Extraherar alla unika liquid-variabler från en sträng.
 *
 * @param text Strängen att söka i.
 * @returns Lista med unika liquid-variabler, t.ex. `['{{förnamn}}', '{{efternamn}}']`.
 */
const getLiquidsFromString = (text: string) => {
  const matches = [...text.matchAll(regex)];
  const result = [...new Set(matches.map(match => match[0]))];
  return result;
};

/**
 * Ersätter liquid-variabler i en Google Slides-presentation via Slides API:s `batchUpdate`.
 *
 * @param file Filen vars innehåll ska uppdateras.
 * @param variables Nyckel-värde-par med liquid-variabler och ersättningssträngar.
 */
export function replaceLiquidInSlide(file: FileWithLiquid, variables: Variables) {
  Logger.log(`Byter ut variabler i Slide: ${file.id}`);
  Logger.log(file.liquids);
  Logger.log(variables);
  const requests = file.liquids
    .filter(liquid => variables[liquid])
    .map<GoogleAppsScript.Slides.Schema.Request>(liquid => ({
      replaceAllText: {
        replaceText: variables[liquid],
        containsText: {
          text: liquid,
          matchCase: false,
        },
      },
    }));
  Logger.log(requests);
  const res = Slides.Presentations?.batchUpdate({ requests }, file.id);
  Logger.log(res);
}

/**
 * Läser ut alla unika liquid-variabler från ett Google Sheets-kalkylblad.
 * Söker igenom alla celler som innehåller `{{`.
 *
 * @param fileId Google Drive fil-ID för kalkylbladet.
 * @returns Lista med unika liquid-variabler funna i kalkylbladet.
 */
export function getLiquidsFromSheet(fileId: string) {
  const timerName = `getLiquidsFromSheet ${fileId}`;
  console.time(timerName);
  const ss = SpreadsheetApp.openById(fileId);
  const searchTerm = '{{';

  const ranges = ss.createTextFinder(searchTerm).findAll();
  const result: string[] = [];
  ranges.forEach(range => {
    const matches = range.getValue().matchAll(/{{.+?}}/g);
    [...matches].forEach(match => result.push(match[0]));
  });
  console.timeEnd(timerName);
  return [...new Set(result)];
}

/**
 * Läser ut alla unika liquid-variabler från en Google Slides-presentation.
 * Söker igenom alla slides, shapes och tabeller.
 *
 * @param fileId Google Drive fil-ID för presentationen.
 * @returns Lista med unika liquid-variabler funna i presentationen.
 */
export function getLiquidsFromSlide(fileId: string) {
  const timerName = `getLiquidsFromSlide ${fileId}`;
  console.time(timerName);
  const presentation = SlidesApp.openById(fileId);
  let text = '';
  presentation.getSlides().forEach(slide => {
    slide.getShapes().forEach(shape => {
      text += ' ' + shape.getText().asString();
    });
    slide.getTables().forEach(table => {
      for (let r = 0; r < table.getNumRows(); r++) {
        for (let c = 0; c < table.getNumColumns(); c++) {
          text += ' ' + table.getCell(r, c).getText().asString();
        }
      }
    });
  });
  const result = getLiquidsFromString(text);
  console.timeEnd(timerName);
  return result;
}
