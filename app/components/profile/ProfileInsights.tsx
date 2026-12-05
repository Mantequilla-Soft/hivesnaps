import React, { useState } from 'react';
import { View, Text, Pressable, Linking, StyleSheet } from 'react-native';
import { FontAwesome } from '@expo/vector-icons';
import { useProfileInsights } from '../../../hooks/useProfileInsights';
import { scoreBandColors } from '../../../constants/Colors';
import {
  curationLevel,
  formatFirstSeen,
  languageName,
  type ContentProfile,
  type CurationLevel,
  type CurationScore,
} from '../../../services/profileInsightsService';

interface Colors {
  text: string;
  textSecondary: string;
  bubble: string;
  border: string;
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

/**
 * snapie.io's profile insights: the account's content profile (topics,
 * languages, top community, time on Hive) and its curation score. Each part
 * shows only when its source has something for the account.
 */
export const ProfileInsights: React.FC<{ username: string; colors: Colors }> = ({ username, colors }) => {
  const { curation, content } = useProfileInsights(username);
  if (!curation && !content) return null;
  return (
    <View style={styles.wrap}>
      {content && <ContentCard content={content} colors={colors} />}
      {curation && <CurationCard username={username} curation={curation} colors={colors} />}
    </View>
  );
};

const ContentCard: React.FC<{ content: ContentProfile; colors: Colors }> = ({ content, colors }) => {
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
      style={[styles.card, { backgroundColor: colors.bubble, borderColor: colors.border }]}
      accessible
      accessibilityLabel={[
        'Content profile',
        content.topics.length ? `topics: ${content.topics.join(', ')}` : null,
        ...facts,
      ]
        .filter(Boolean)
        .join('. ')}
    >
      <Text style={[styles.heading, { color: colors.textSecondary }]}>CONTENT PROFILE</Text>
      {content.topics.length > 0 && (
        <View style={styles.pills}>
          {content.topics.map(t => (
            <View key={t} style={[styles.pill, { borderColor: `${colors.button}55`, backgroundColor: `${colors.button}18` }]}>
              <Text style={[styles.pillText, { color: colors.text }]}>{t}</Text>
            </View>
          ))}
        </View>
      )}
      {facts.length > 0 && <Text style={[styles.facts, { color: colors.textSecondary }]}>{facts.join('  ·  ')}</Text>}
    </View>
  );
};

const CurationCard: React.FC<{ username: string; curation: CurationScore; colors: Colors }> = ({
  username,
  curation,
  colors,
}) => {
  const [open, setOpen] = useState(false);
  const band = curationLevel(curation.score);
  const level = { bg: scoreBandColors[band].fill, fg: scoreBandColors[band].text, label: LEVEL_LABEL[band] };

  return (
    <View style={[styles.card, styles.curationCard, { backgroundColor: colors.bubble, borderColor: colors.border }]}>
      <Pressable
        onPress={() => setOpen(o => !o)}
        style={styles.curationHeader}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Curation score ${curation.score}, ${level.label}`}
        accessibilityHint={open ? 'Hides the details' : 'Shows how the score is made up'}
      >
        <Text style={[styles.heading, styles.headingInline, { color: colors.textSecondary }]}>CURATION SCORE</Text>
        <View style={[styles.chip, { backgroundColor: level.bg }]}>
          <Text style={[styles.chipText, { color: level.fg }]}>
            {curation.score} · {level.label}
          </Text>
        </View>
        <View style={styles.flex} />
        <FontAwesome name={open ? 'chevron-up' : 'chevron-down'} size={12} color={colors.textSecondary} />
      </Pressable>

      {open && (
        <View style={styles.details}>
          <SubScore label="Author diversity" hint="How many different authors they vote for" value={curation.subScores.breadth} colors={colors} />
          <SubScore label="Vote distribution" hint="How evenly vote weight is spread" value={curation.subScores.distribution} colors={colors} />
          <SubScore label="No self-votes" hint="100% means they don't vote for themselves" value={curation.subScores.antiSelf} colors={colors} />
          <View style={styles.metrics}>
            <Metric value={String(curation.voteCount)} label="Votes (7 days)" colors={colors} />
            <Metric value={String(curation.uniqueAuthors)} label="Authors" colors={colors} />
            <Metric value={`${Math.round(curation.giniCoefficient * 100)}%`} label="Concentration" colors={colors} />
          </View>
          <Pressable
            onPress={() => Linking.openURL(`https://mantecurated.3speak.tv/@${encodeURIComponent(username)}`).catch(() => {})}
            accessibilityRole="link"
            style={styles.link}
          >
            <Text style={[styles.linkText, { color: colors.button }]}>View full curator profile</Text>
            <FontAwesome name="external-link" size={11} color={colors.button} />
          </Pressable>
        </View>
      )}
    </View>
  );
};

const SubScore: React.FC<{ label: string; hint: string; value: number; colors: Colors }> = ({ label, hint, value, colors }) => {
  const pct = Math.round(value * 100);
  return (
    <View style={styles.subScore} accessible accessibilityLabel={`${label}, ${pct} percent. ${hint}`}>
      <View style={styles.subScoreRow}>
        <Text style={[styles.subScoreLabel, { color: colors.textSecondary }]}>{label}</Text>
        <Text style={[styles.subScoreValue, { color: colors.text }]}>{pct}%</Text>
      </View>
      <View style={[styles.track, { backgroundColor: colors.border }]}>
        <View style={[styles.fill, { width: `${pct}%`, backgroundColor: barColor(value) }]} />
      </View>
    </View>
  );
};

const Metric: React.FC<{ value: string; label: string; colors: Colors }> = ({ value, label, colors }) => (
  <View style={styles.metric}>
    <Text style={[styles.metricValue, { color: colors.text }]}>{value}</Text>
    <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>{label}</Text>
  </View>
);

const styles = StyleSheet.create({
  wrap: { width: '100%', gap: 10, marginBottom: 16 },
  card: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12 },
  curationCard: { paddingVertical: 0 },
  heading: { fontSize: 11, fontWeight: '700', letterSpacing: 1, marginBottom: 10 },
  headingInline: { marginBottom: 0 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  pill: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontSize: 13 },
  facts: { fontSize: 12, lineHeight: 18 },
  curationHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12 },
  chip: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  chipText: { fontSize: 12, fontWeight: '700' },
  flex: { flex: 1 },
  details: { paddingBottom: 12, gap: 10 },
  subScore: { gap: 4 },
  subScoreRow: { flexDirection: 'row', justifyContent: 'space-between' },
  subScoreLabel: { fontSize: 12 },
  subScoreValue: { fontSize: 12, fontWeight: '700' },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  metrics: { flexDirection: 'row', justifyContent: 'space-around', marginTop: 4 },
  metric: { alignItems: 'center' },
  metricValue: { fontSize: 15, fontWeight: '700' },
  metricLabel: { fontSize: 11 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  linkText: { fontSize: 13, fontWeight: '600' },
});
