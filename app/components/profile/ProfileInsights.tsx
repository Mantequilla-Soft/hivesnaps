import React, { useState } from 'react';
import { View, Text, Pressable, Linking } from 'react-native';
import { FontAwesome } from '@expo/vector-icons';
import { useProfileInsights } from '../../../hooks/useProfileInsights';
import { scoreBandColors } from '../../../constants/Colors';
import { createProfileScreenStyles } from '../../../styles/ProfileScreenStyles';
import {
  curationLevel,
  formatFirstSeen,
  languageName,
  type ContentProfile,
  type CurationLevel,
  type CurationScore,
} from '../../../services/profileInsightsService';

type Styles = ReturnType<typeof createProfileScreenStyles>;

interface ColorScheme {
  textSecondary: string;
  button: string;
}

const LEVEL_LABEL: Record<CurationLevel, string> = {
  excellent: 'Excellent',
  good: 'Good',
  fair: 'Fair',
  poor: 'Poor',
};

// Sub-score bars use the same bands' fills: 66%+ good, 41%+ fair, else poor.
const barColor = (v: number): string =>
  (v >= 0.66 ? scoreBandColors.good : v >= 0.41 ? scoreBandColors.fair : scoreBandColors.poor).fill;

interface Props {
  username: string;
  colors: ColorScheme;
  styles: Styles;
}

/**
 * snapie.io's profile insights: the account's content profile (topics,
 * languages, top community, time on Hive) and its curation score. Each part
 * shows only when its source has something for the account. Styles come
 * from styles/ProfileScreenStyles.ts, like the other profile sections.
 */
export const ProfileInsights: React.FC<Props> = ({ username, colors, styles }) => {
  const { curation, content } = useProfileInsights(username);
  if (!curation && !content) return null;
  return (
    <View style={styles.insightsWrap}>
      {content && <ContentCard content={content} styles={styles} />}
      {curation && <CurationCard username={username} curation={curation} colors={colors} styles={styles} />}
    </View>
  );
};

const ContentCard: React.FC<{ content: ContentProfile; styles: Styles }> = ({ content, styles }) => {
  const since = content.firstSeen ? formatFirstSeen(content.firstSeen) : null;
  const langs = content.languages.slice(0, 2).map(languageName).join(' · ');
  const facts = [
    content.totalPosts > 0 ? `${content.totalPosts.toLocaleString()} posts` : null,
    since ? `on Hive since ${since}` : null,
    langs ? `writes in ${langs}` : null,
    content.topCommunity ? `top community ${content.topCommunity.name}` : null,
  ].filter((f): f is string => !!f);

  return (
    <View
      style={styles.insightCard}
      accessible
      accessibilityLabel={[
        'Content profile',
        content.topics.length ? `topics: ${content.topics.join(', ')}` : null,
        ...facts,
      ]
        .filter(Boolean)
        .join('. ')}
    >
      <Text style={styles.insightHeading}>CONTENT PROFILE</Text>
      {content.topics.length > 0 && (
        <View style={styles.insightPills}>
          {content.topics.map(t => (
            <View key={t} style={styles.insightPill}>
              <Text style={styles.insightPillText}>{t}</Text>
            </View>
          ))}
        </View>
      )}
      {facts.length > 0 && <Text style={styles.insightFacts}>{facts.join('  ·  ')}</Text>}
    </View>
  );
};

const CurationCard: React.FC<{ username: string; curation: CurationScore; colors: ColorScheme; styles: Styles }> = ({
  username,
  curation,
  colors,
  styles,
}) => {
  const [open, setOpen] = useState(false);
  const band = curationLevel(curation.score);
  const label = LEVEL_LABEL[band];

  return (
    <View style={[styles.insightCard, styles.insightCurationCard]}>
      <Pressable
        onPress={() => setOpen(o => !o)}
        style={styles.insightCurationHeader}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Curation score ${curation.score}, ${label}`}
        accessibilityHint={open ? 'Hides the details' : 'Shows how the score is made up'}
      >
        <Text style={[styles.insightHeading, styles.insightHeadingInline]}>CURATION SCORE</Text>
        {/* The band's fill and text colors depend on the score. */}
        <View style={[styles.insightChip, { backgroundColor: scoreBandColors[band].fill }]}>
          <Text style={[styles.insightChipText, { color: scoreBandColors[band].text }]}>
            {curation.score} · {label}
          </Text>
        </View>
        <View style={styles.insightSpacer} />
        <FontAwesome name={open ? 'chevron-up' : 'chevron-down'} size={12} color={colors.textSecondary} />
      </Pressable>

      {open && (
        <View style={styles.insightDetails}>
          <SubScore label="Author diversity" hint="How many different authors they vote for" value={curation.subScores.breadth} styles={styles} />
          <SubScore label="Vote distribution" hint="How evenly vote weight is spread" value={curation.subScores.distribution} styles={styles} />
          <SubScore label="No self-votes" hint="100% means they don't vote for themselves" value={curation.subScores.antiSelf} styles={styles} />
          <View style={styles.insightMetrics}>
            <Metric value={String(curation.voteCount)} label="Votes (7 days)" styles={styles} />
            <Metric value={String(curation.uniqueAuthors)} label="Authors" styles={styles} />
            <Metric value={`${Math.round(curation.giniCoefficient * 100)}%`} label="Concentration" styles={styles} />
          </View>
          <Pressable
            onPress={() => Linking.openURL(`https://mantecurated.3speak.tv/@${encodeURIComponent(username)}`).catch(() => {})}
            accessibilityRole="link"
            style={styles.insightLink}
          >
            <Text style={styles.insightLinkText}>View full curator profile</Text>
            <FontAwesome name="external-link" size={11} color={colors.button} />
          </Pressable>
        </View>
      )}
    </View>
  );
};

const SubScore: React.FC<{ label: string; hint: string; value: number; styles: Styles }> = ({ label, hint, value, styles }) => {
  const pct = Math.round(value * 100);
  return (
    <View style={styles.insightSubScore} accessible accessibilityLabel={`${label}, ${pct} percent. ${hint}`}>
      <View style={styles.insightSubScoreRow}>
        <Text style={styles.insightSubScoreLabel}>{label}</Text>
        <Text style={styles.insightSubScoreValue}>{pct}%</Text>
      </View>
      <View style={styles.insightTrack}>
        {/* Width and color depend on the value. */}
        <View style={[styles.insightFill, { width: `${pct}%`, backgroundColor: barColor(value) }]} />
      </View>
    </View>
  );
};

const Metric: React.FC<{ value: string; label: string; styles: Styles }> = ({ value, label, styles }) => (
  <View style={styles.insightMetric}>
    <Text style={styles.insightMetricValue}>{value}</Text>
    <Text style={styles.insightMetricLabel}>{label}</Text>
  </View>
);
