import { fr } from '@shared/i18n'
import { ExtLink } from './Modal'

export function GoogleGuide(): JSX.Element {
  if (!fr)
    return (
      <div className="guide">
        <p className="guideNote">
          💶 <b>No cost.</b> Creating a project, enabling the Google Sheets API and creating OAuth
          credentials are free. The Sheets API is not billed by use and no billing account is
          needed — do not link any payment method.
        </p>
        <p className="guideNote">
          🔗 Squadron does not open the browser from this panel: a click on a link <b>copies its
          address</b>, to paste in your browser.
        </p>
        <p className="guideNote">
          🏢 <b>Organization (Workspace) account: choose “Internal”.</b> See step 3 — no cost, no
          “unverified app” screen and no sign-in expiry.
        </p>

        <h4>1. Google Cloud project</h4>
        <ol>
          <li>Go to <ExtLink href="https://console.cloud.google.com/">console.cloud.google.com</ExtLink>.</li>
          <li>Create a project (e.g. “Time sheet”) or select one.</li>
        </ol>

        <h4>2. Enable the Google Sheets API</h4>
        <ol>
          <li>Menu ☰ → <b>APIs &amp; Services → Library</b>.</li>
          <li>Search for <b>Google Sheets API</b> → <b>Enable</b>.</li>
          <li>Same for <b>Google Calendar API</b> (the week’s meetings, read only).</li>
        </ol>

        <h4>3. OAuth consent screen → “Internal”</h4>
        <ol>
          <li><b>APIs &amp; Services → OAuth consent screen</b>.</li>
          <li>User type: <b>Internal</b> → Create (recommended for a company account).</li>
          <li>Fill in the app name + support/developer emails. Save.</li>
        </ol>
        <p className="guideNote">
          If “Internal” is greyed out: take <b>External</b>, then click <b>“Publish app”</b>. At the
          first sign-in, on the “Google hasn’t verified this app” screen → <b>Advanced → Go
          to…</b> (free, lasting).
        </p>

        <h4>4. Create the OAuth client ID</h4>
        <ol>
          <li><b>APIs &amp; Services → Credentials → Create credentials → OAuth client ID</b>.</li>
          <li>Type: <b>Desktop app</b>. Name: “Time sheet”. Create.</li>
          <li>Keep the window open: it shows the <b>Client ID</b> and the <b>Client secret</b>.</li>
        </ol>

        <h4>5. In Squadron</h4>
        <ol>
          <li>
            <b>Settings › Extensions › Time sheet › Google client</b> → add an account with the
            client ID and secret → <b>Test the connection</b>, then save.
          </li>
          <li>Here, paste the <b>timesheet URL</b> below, then <b>Save</b>.</li>
          <li>
            <b>Sign in to Google</b> → copy the address shown into your browser → allow. The browser
            lands on a page that does not load (<code>127.0.0.1</code>): that is expected, <b>copy its
            address</b> and paste it here.
          </li>
          <li><b>Refresh from Google</b> → the project list fills in.</li>
        </ol>
        <p className="guideNote">
          The client ID and secret stay in Squadron’s keyring. Google’s refresh token is kept in the
          extension’s data, on this computer.
        </p>
      </div>
    )
  return (
    <div className="guide">
      <p className="guideNote">
        💶 <b>Aucun coût.</b> Créer un projet, activer l’API Google Sheets et créer des
        identifiants OAuth sont gratuits. L’API Sheets n’est pas facturée à l’usage et aucun
        compte de facturation n’est requis — ne liez aucun moyen de paiement.
      </p>
      <p className="guideNote">
        🔗 Squadron n’ouvre pas le navigateur depuis ce panneau : un clic sur un lien <b>copie son
        adresse</b>, à coller dans votre navigateur.
      </p>
      <p className="guideNote">
        🏢 <b>Compte d’organisation (Workspace) : choisissez « Interne ».</b> Voir l’étape 3 — sans
        coût, sans écran « app non vérifiée » et sans expiration de connexion.
      </p>

      <h4>1. Projet Google Cloud</h4>
      <ol>
        <li>Allez sur <ExtLink href="https://console.cloud.google.com/">console.cloud.google.com</ExtLink>.</li>
        <li>Créez un projet (ex. « Saisie de temps ») ou sélectionnez-en un.</li>
      </ol>

      <h4>2. Activer l’API Google Sheets</h4>
      <ol>
        <li>Menu ☰ → <b>APIs et services → Bibliothèque</b>.</li>
        <li>Cherchez <b>Google Sheets API</b> → <b>Activer</b>.</li>
        <li>Pareil pour <b>Google Calendar API</b> (les réunions de la semaine, en lecture seule).</li>
      </ol>

      <h4>3. Écran de consentement OAuth → « Interne »</h4>
      <ol>
        <li><b>APIs et services → Écran de consentement OAuth</b>.</li>
        <li>Type d’utilisateur : <b>Interne</b> → Créer (recommandé pour un compte d’entreprise).</li>
        <li>Renseignez nom de l’app + emails d’assistance/développeur. Enregistrez.</li>
      </ol>
      <p className="guideNote">
        Si « Interne » est grisé : prenez <b>Externe</b>, puis cliquez <b>« Publier l’application »</b>.
        À la 1re connexion, l’écran « Google n’a pas validé cette application » → <b>Paramètres
        avancés → Accéder à…</b> (gratuit, durable).
      </p>

      <h4>4. Créer l’ID client OAuth</h4>
      <ol>
        <li><b>APIs et services → Identifiants → Créer des identifiants → ID client OAuth</b>.</li>
        <li>Type : <b>Application de bureau</b>. Nom : « Saisie de temps ». Créer.</li>
        <li>Gardez la fenêtre ouverte : elle affiche l’<b>ID client</b> et le <b>Code secret du client</b>.</li>
      </ol>

      <h4>5. Dans Squadron</h4>
      <ol>
        <li>
          <b>Réglages › Extensions › Saisie de temps › Client Google</b> → ajoutez un compte avec
          l’ID client et le secret → <b>Tester la connexion</b>, puis enregistrez.
        </li>
        <li>Ici, collez l’<b>URL de la timesheet</b> ci-dessous, puis <b>Enregistrer</b>.</li>
        <li>
          <b>Se connecter à Google</b> → copiez l’adresse affichée dans votre navigateur → autorisez.
          Le navigateur arrive sur une page qui ne s’affiche pas (<code>127.0.0.1</code>) : c’est
          normal, <b>copiez son adresse</b> et collez-la ici.
        </li>
        <li><b>Rafraîchir depuis Google</b> → le référentiel se remplit.</li>
      </ol>
      <p className="guideNote">
        L’ID et le secret client restent dans le trousseau de Squadron. Le jeton de renouvellement
        Google est gardé dans les données de l’extension, sur ce poste.
      </p>
    </div>
  )
}

export function SlackGuide(): JSX.Element {
  if (!fr)
    return (
      <div className="guide">
        <p className="guideNote">
          Messages are posted <b>as you</b> (user token), and posting again <b>updates</b> the
          existing message instead of sending a new one. A destination can go to <b>several
          recipients</b>: channels and/or people (as a direct message); when posting, you choose who
          gets it this time.
        </p>

        <h4>1. Create a Slack app (free)</h4>
        <ol>
          <li>
            <ExtLink href="https://api.slack.com/apps">api.slack.com/apps</ExtLink> → <b>Create New
            App</b> → <b>From scratch</b>.
          </li>
          <li>Name + workspace → <b>Create App</b>.</li>
        </ol>

        <h4>2. Add the user scopes</h4>
        <ol>
          <li>In the app: <b>Features → OAuth &amp; Permissions</b>.</li>
          <li>
            <b>User Token Scopes</b> section (not Bot) → <b>Add an OAuth Scope</b> →{' '}
            <code>chat:write</code> (post), then <code>im:write</code> (send direct messages to
            people).
          </li>
        </ol>
        <p className="guideNote">
          ⚠️ Not through <b>Basic Information → App-Level Tokens</b>: that is another kind of token
          (<code>xapp-…</code>), where <code>chat:write</code> does not exist.
        </p>

        <h4>3. Install and get the token</h4>
        <ol>
          <li>At the top: <b>Install to Workspace</b> → <b>Allow</b>.</li>
          <li>
            Copy the <b>User OAuth Token</b> <code>xoxp-…</code> → paste it in Squadron:{' '}
            <b>Settings › Extensions › Time sheet › Slack user token</b>, then come back here and
            click <b>Test the token</b>.
          </li>
        </ol>
        <p className="guideNote">
          Scope added later (e.g. <code>im:write</code>): click <b>Reinstall to Workspace</b>, then
          paste the token it shows into Squadron again.
        </p>
        <p className="guideNote">
          <b>Allow</b> button greyed out with a <b>“Post to”</b> channel field (an app that used
          webhooks): pick any channel, e.g. your conversation with yourself. It only creates an
          unused webhook; your old webhooks keep working.
        </p>

        <h4>4. Get the ID of each recipient</h4>
        <ol>
          <li>
            <b>Channel</b>: open it → <b>channel name → at the bottom of the details window</b>:
            <b> Copy channel ID</b> (e.g. <code>C0123ABC</code>). Join the channel with your account
            (else posting fails).
          </li>
          <li>
            <b>Person</b> (direct message): their profile → <b>⋯ → Copy member ID</b> (e.g.{' '}
            <code>U0123ABC</code>).
          </li>
          <li>You can also paste a Slack link or a <code>{'<@…>'}</code> mention: the ID is taken from it.</li>
        </ol>

        <h4>5. In the app (below)</h4>
        <ol>
          <li>
            Create one <b>destination</b> per message: short id, one or more <b>recipients</b>,
            intro message.
          </li>
          <li>
            <b>Test</b> a recipient: a channel gets a test message; for a person, access is checked{' '}
            <b>without sending them anything</b>.
          </li>
          <li>Map each <b>project</b> to a destination in the mapping.</li>
        </ol>

        <h4>6. Mention (@Someone)</h4>
        <ol>
          <li>In Slack: the person’s profile → <b>⋯ → Copy member ID</b> (e.g. <code>U0123ABC</code>).</li>
          <li>
            Put <code>U0123ABC</code> in <b>Default mention(s)</b> (the <code>&lt;@…&gt;</code> wrapper
            is added on its own; several IDs separated by a space to mention several people), and{' '}
            <code>{'{mention}'}</code> in the intro.
          </li>
        </ol>
        <p className="guideNote">
          The <code>xoxp-…</code> token is a secret: Squadron keeps it in the system keyring and the
          extension never reads it.
        </p>
      </div>
    )
  return (
    <div className="guide">
      <p className="guideNote">
        Les messages sont publiés <b>sous votre identité</b> (jeton utilisateur), et republier
        <b> met à jour</b> le message existant plutôt que d’en renvoyer un. Une destination peut
        partir vers <b>plusieurs destinataires</b> : des canaux et/ou des personnes (en message
        privé) ; à la publication, vous choisissez à qui l’envoyer cette fois-ci.
      </p>

      <h4>1. Créer une app Slack (gratuit)</h4>
      <ol>
        <li>
          <ExtLink href="https://api.slack.com/apps">api.slack.com/apps</ExtLink> → <b>Create New
          App</b> → <b>From scratch</b>.
        </li>
        <li>Nom + espace de travail → <b>Create App</b>.</li>
      </ol>

      <h4>2. Ajouter les scopes utilisateur</h4>
      <ol>
        <li>Dans l’app : <b>Features → OAuth &amp; Permissions</b>.</li>
        <li>
          Section <b>User Token Scopes</b> (pas Bot) → <b>Add an OAuth Scope</b> →{' '}
          <code>chat:write</code> (publier), puis <code>im:write</code> (écrire à des personnes en
          message privé).
        </li>
      </ol>
      <p className="guideNote">
        ⚠️ Pas via <b>Basic Information → App-Level Tokens</b> : c’est un autre type de jeton
        (<code>xapp-…</code>), où <code>chat:write</code> n’existe pas.
      </p>

      <h4>3. Installer et récupérer le jeton</h4>
      <ol>
        <li>En haut : <b>Install to Workspace</b> → <b>Allow</b>.</li>
        <li>
          Copiez le <b>User OAuth Token</b> <code>xoxp-…</code> → collez-le dans Squadron :{' '}
          <b>Réglages › Extensions › Saisie de temps › Jeton utilisateur Slack</b>, puis revenez ici
          et cliquez <b>Tester le jeton</b>.
        </li>
      </ol>
      <p className="guideNote">
        Scope ajouté après coup (ex. <code>im:write</code>) : cliquez <b>Reinstall to Workspace</b>,
        puis recollez le jeton affiché dans Squadron.
      </p>
      <p className="guideNote">
        Bouton <b>Permettre</b> grisé avec un champ <b>« Canal pour webhook »</b> (app qui utilisait les
        webhooks) : choisissez n’importe quel canal, par ex. votre conversation avec vous-même. Ça crée
        juste un webhook inutilisé ; vos anciens webhooks restent valides.
      </p>

      <h4>4. Récupérer l’ID de chaque destinataire</h4>
      <ol>
        <li>
          <b>Canal</b> : ouvrez-le → <b>nom du canal → tout en bas de la fenêtre d’infos</b> :
          <b> Copier l’ID du canal</b> (ex. <code>C0123ABC</code>). Rejoignez le canal avec votre compte
          (sinon la publication échoue).
        </li>
        <li>
          <b>Personne</b> (message privé) : son profil → <b>⋯ → Copier l’ID du membre</b> (ex.{' '}
          <code>U0123ABC</code>).
        </li>
        <li>Vous pouvez aussi coller un lien Slack ou une mention <code>{'<@…>'}</code> : l’ID en est extrait.</li>
      </ol>

      <h4>5. Dans l’application (ci-dessous)</h4>
      <ol>
        <li>
          Créez une <b>destination</b> par message : id court, un ou plusieurs <b>destinataires</b>,
          message d’intro.
        </li>
        <li>
          <b>Tester</b> un destinataire : un canal reçoit un message de test ; pour une personne,
          l’accès est vérifié <b>sans rien lui envoyer</b>.
        </li>
        <li>Associez chaque <b>projet</b> à une destination dans le mapping.</li>
      </ol>

      <h4>6. Mention (@Quelqu’un)</h4>
      <ol>
        <li>Dans Slack : profil de la personne → <b>⋯ → Copier l’ID du membre</b> (ex. <code>U0123ABC</code>).</li>
        <li>
          Mettez <code>U0123ABC</code> dans <b>Mention par défaut</b> (l’enveloppe <code>&lt;@…&gt;</code>{' '}
          est ajoutée seule ; plusieurs IDs séparés par un espace pour mentionner plusieurs
          personnes), et <code>{'{mention}'}</code> dans l’intro.
        </li>
      </ol>
      <p className="guideNote">
        Le jeton <code>xoxp-…</code> est un secret : Squadron le garde dans le trousseau du système
        et l’extension ne le lit jamais.
      </p>
    </div>
  )
}
