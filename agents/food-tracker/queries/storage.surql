SELECT * FROM food_event WHERE id = $id AND owner = $owner;
SELECT * FROM food_event WHERE owner = $owner ORDER BY receivedAt;
UPDATE $id SET currentItems = $items, corrections += [$correction], status = "corrected", revision += 1 WHERE owner = $owner AND revision = $revision RETURN AFTER;
UPDATE $id SET status = "confirmed", revision += 1 WHERE owner = $owner RETURN AFTER;
