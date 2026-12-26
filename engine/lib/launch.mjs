/** What to do around one post. "engine" steps are automatic; "you" steps have no API, so a person does them. */
export function launchPlan(script) {
  const long = script.type === 'long';
  return [
    ['A day before', [
      ['you', 'Read the script once more. Check every name, number and joke.'],
      ['engine', `check, post and thumbs for ${script.id}`],
      ['you', 'Pick the thumbnail. Look at it on your own phone.']
    ]],
    ['When it posts', [
      ['engine', 'Uploads with title, description, hashtags and cover.'],
      ['you', 'Pin one comment: the source, plus one question people can answer about their own place.'],
      ...(long
        ? [['you', 'Add an end screen: the next video and the subscribe button.'], ['you', 'In Studio, start a title and thumbnail test with 2 or 3 clearly different ideas.']]
        : [['you', script.next_video?.url ? `Set the Related video to: ${script.next_video.title}` : 'If a long video goes deeper, set it as the Related video.']])
    ]],
    ['In the first hour', [
      ['you', 'Reply to real comments. Send the link to groups that care about this topic.']
    ]],
    ['After a day', [
      ['you', 'Correct any mistake in a pinned comment and the description.'],
      ['you', 'Turn the best question into the next Short.']
    ]],
    ['After a week', [
      ['engine', 'learn ranks it against your videos of similar length.'],
      ['you', 'Change one thing in the next video, not five.']
    ]]
  ];
}

/**
 * The first weak link for one video, judged against this channel's own videos.
 * studio holds numbers typed in from YouTube Studio: { clickRate, clickRateUsual, stayed, stayedUsual }.
 */
export function diagnose(video, { short, studio = {}, now = new Date() } = {}) {
  if (now - new Date(video.publishedAt) < 7 * 86400000) return { step: 'wait', advice: 'Less than a week old. Do not judge it yet.' };
  if (video.rank === null || video.rank === undefined) return { step: 'collect', advice: 'You need 6 videos of similar length before this means anything.' };
  if (!short && studio.clickRate !== undefined && studio.clickRate < studio.clickRateUsual * 0.75) return { step: 'package', advice: 'Few people clicked. Change the thumbnail first, then the title.' };
  if (short && studio.stayed !== undefined && studio.stayed < studio.stayedUsual * 0.85) return { step: 'first_frame', advice: 'People swiped away. Change the first picture and the first line.' };
  if (video.rank < 25) return { step: 'story', advice: 'People left early for a video this long. Find the steepest drop in Studio and cut there.' };
  if (video.rank >= 75) return { step: 'repeat', advice: 'It held people well. Make the next one on a related topic.' };
  return { step: 'steady', advice: 'Normal for you. Spend the effort on a stronger topic.' };
}
