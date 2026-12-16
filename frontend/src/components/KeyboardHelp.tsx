import React from 'react';
import type { LanguageCode } from '../types/stem';
import { t } from '../i18n';

const ROWS: [string[], string, string][] = [
  [['←', '→'], 'Previous / next node, point or term', 'पिछला / अगला नोड, बिंदु या पद'],
  [['↑', '↓'], 'Follow a connection, jump to a landmark, or go up / into an equation', 'जुड़ाव का अनुसरण, महत्वपूर्ण बिंदु पर कूदना, या समीकरण में ऊपर / अंदर जाना'],
  [['R'], 'Read the current item again', 'वर्तमान भाग फिर पढ़ें'],
  [['P'], 'Guided tour, curve sweep, or read the whole equation', 'निर्देशित भ्रमण, वक्र सुनना, या पूरा समीकरण पढ़ना'],
  [['L'], 'Switch English / हिंदी', 'अंग्रेज़ी / हिंदी बदलें'],
  [['Space'], 'Speak a question to the tutor', 'ट्यूटर से बोलकर प्रश्न पूछें'],
  [['Ctrl', 'B'], 'Curtain on / off', 'पर्दा चालू / बंद'],
];

export const KeyboardHelp: React.FC<{ language: LanguageCode }> = ({ language }) => (
  <details>
    <summary>{t(language, 'keyboard')}</summary>
    <table className="data" style={{ marginTop: '.5rem' }}>
      <tbody>
        {ROWS.map(([keys, en, hi]) => (
          <tr key={keys.join('+')}>
            <td style={{ whiteSpace: 'nowrap', width: '9rem' }}>
              {keys.map((k, i) => (
                <React.Fragment key={k}>
                  {i > 0 && ' + '}
                  <kbd>{k}</kbd>
                </React.Fragment>
              ))}
            </td>
            <td>{language === 'hi' ? hi : en}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </details>
);
